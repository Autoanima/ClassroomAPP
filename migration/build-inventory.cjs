const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'gas/Code.gs'),'utf8');
const actions=[...new Set([...source.matchAll(/case '([^']+)':/g)].map(x=>x[1]))].sort();
const sheets=[...source.matchAll(/const (SHEET_\w+)\s*=\s*'([^']+)'/g)].map(x=>({constant:x[1],name:x[2]}));
const services=[...new Set([...source.matchAll(/\b(SpreadsheetApp|DriveApp|PropertiesService|CacheService|LockService|Utilities|UrlFetchApp|ScriptApp)\.(\w+)/g)].map(x=>x[1]+'.'+x[2]))].sort();
fs.writeFileSync(path.join(__dirname,'inventory.json'),JSON.stringify({source:'gas/Code.gs',actions,sheets,services},null,2)+'\n');
console.log(JSON.stringify({actions:actions.length,sheetConstants:sheets.length,services:services.length}));
