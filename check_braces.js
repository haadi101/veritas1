const fs = require('fs');
const code = fs.readFileSync('deploy.js', 'utf8');
let open = 0;
let line = 1;
for (let i = 0; i < code.length; i++) {
    const char = code[i];
    if (char === '\n') line++;
    if (char === '{') open++;
    if (char === '}') {
        open--;
        if (open < 0) {
            console.log(`❌ Negative balance at line ${line}`);
            break;
        }
    }
}
console.log('Final Balance:', open);
