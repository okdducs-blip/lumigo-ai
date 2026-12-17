import test from "node:test";
import assert from "node:assert/strict";
import { scanSource, optimizeSchedule } from "../advanced-tools.mjs";

test("scanner detects common defensive-review patterns and reports line numbers",()=>{
 const result=scanSource('const x = 1;\nconst api_key = "abcdefghijklmnop";\nnode.innerHTML = userInput;');
 assert.equal(result.scannedLines,3);
 assert.ok(result.findings.some(x=>x.id==="hardcoded-secret"&&x.line===2));
 assert.ok(result.findings.some(x=>x.id==="unsafe-html"&&x.line===3));
 assert.equal(result.counts.high,1);
});
test("scanner returns a clean result for benign source",()=>{
 assert.equal(scanSource("const greeting = 'hello';").findings.length,0);
});
test("scanner enforces the local input size limit",()=>{
 assert.throws(()=>scanSource("x".repeat(50001)),/50 KB/);
});
test("optimizer schedules high priority tasks first and respects daily capacity",()=>{
 const result=optimizeSchedule("Low | 2 | 1\nHigh | 5 | 5\nMid | 2 | 3",4);
 assert.equal(result.totalHours,9);
 assert.equal(result.days.length,3);
 assert.equal(result.days[0].items[0].name,"High");
 assert.ok(result.days.every(day=>day.used<=4));
});
test("optimizer validates malformed task rows and capacity",()=>{
 assert.throws(()=>optimizeSchedule("Bad row",6),/use Name/);
 assert.throws(()=>optimizeSchedule("Task | 2 | 9",6),/invalid/);
 assert.throws(()=>optimizeSchedule("Task | 2 | 3",25),/between 1 and 24/);
});

test("optimizer preserves hundredth-hour precision without dropping tiny tasks",()=>{
 const result=optimizeSchedule("Small | 0.01 | 5\nNext | 0.02 | 4",1);
 assert.equal(result.totalHours,0.03);
 assert.equal(result.days.length,1);
 assert.equal(result.days[0].used,0.03);
 
});
test("optimizer rejects precision it cannot represent exactly",()=>{
 assert.throws(()=>optimizeSchedule("Task | 0.001 | 3",6),/up to 2 decimal places/);
 assert.throws(()=>optimizeSchedule("Task | 1 | 3",0.001),/at most 2 decimal places/);
});

test("scanner flags cleartext HTTP but does not flag HTTPS URLs",()=>{
 const secure=scanSource('fetch("https://api.example.com/data");');
 const insecure=scanSource('fetch("http://api.example.com/data");');
 assert.equal(secure.findings.some(x=>x.id==="cleartext-http"),false);
 assert.equal(insecure.findings.some(x=>x.id==="cleartext-http"),true);
});
test("scanner does not mislabel an ordinary public JWT as a service-role secret",()=>{
 const publicJwt='const anonToken = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature";';
 const result=scanSource(publicJwt);
 assert.equal(result.findings.some(x=>x.id==="service-role"),false);
});
test("scanner still detects a service-role credential when its context is explicit",()=>{
 const result=scanSource('const SUPABASE_SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiJ9.secret";');
 assert.equal(result.findings.some(x=>x.id==="service-role"),true);
});
