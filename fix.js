const fs = require('fs');
const path = require('path');

const targetFile = path.join(__dirname, 'server/routes.ts');
let content = fs.readFileSync(targetFile, 'utf8');

// replace req.params.SOMETHING with String(req.params.SOMETHING)
content = content.replace(/req\.params\.([a-zA-Z0-9_]+)/g, "String(req.params.$1)");

// also replace req.query.ignoreDuplicate with String(req.query.ignoreDuplicate)
content = content.replace(/req\.query\.ignoreDuplicate !== 'true'/g, "String(req.query.ignoreDuplicate) !== 'true'");

content = content.replace(/req\.headers\["x-user-id"\](?: as string)?/g, 'String(req.headers["x-user-id"])');

fs.writeFileSync(targetFile, content, 'utf8');
console.log('Fixed req.params issues');
