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
