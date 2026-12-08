const fs = require('fs');
const vm = require('vm');

try {
    const code = fs.readFileSync('./deploy.js', 'utf8');
    new vm.Script(code);
    console.log('✅ Syntax OK');
} catch (e) {
    console.log('❌ Syntax Error:');
    console.log(e.message);
    console.log(`Line: ${e.lineNumber}, Column: ${e.column}`);
}
