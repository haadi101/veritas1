import fs from 'fs';

const inputFile = './Ostium-Whitepaper.txt';
const outputFile = './Ostium-Whitepaper.md';

const emojiMap = {
    '👋': 'Welcome',
    '👀': 'Explained',
    '👁️': 'Technical Overview',
    '🎯': 'Thesis',
    '💾': 'Glossary',
    '🏍️': 'Protocol Overview',
    '📖': 'Opening Trades',
    '🥅': 'Holding Trades'
};

try {
    const data = fs.readFileSync(inputFile, 'utf8');
    const lines = data.split('\n');
    let newLines = [];
    let skipNext = false;

    for (let i = 0; i < lines.length; i++) {
        let line = lines[i].trim();

        if (skipNext) {
            skipNext = false;
            continue;
        }

        // Check if line is just an emoji from our map
        if (emojiMap[line]) {
            // Look ahead for the title
            let title = "";
            if (i + 1 < lines.length && lines[i + 1].trim().length > 0) {
                title = lines[i + 1].trim();
                skipNext = true; // Skip the next line as we used it for the header
            } else {
                title = emojiMap[line];
            }
            newLines.push(`\n# ${title}\n`);
        }
        // Keep existing headers
        else if (line.startsWith('###')) {
            newLines.push(`\n${line}\n`);
        }
        // Handle sub-headers (simple heuristic: short lines ending in nothing or specific keywords, but let's be careful)
        // For now, let's trust the H1 structure and just keep the text.
        // We can manually refine if needed, but H1 splitting is the biggest win.
        else {
            newLines.push(lines[i]);
        }
    }

    fs.writeFileSync(outputFile, newLines.join('\n'));
    console.log(`✅ Converted ${inputFile} to ${outputFile}`);

} catch (err) {
    console.error(err);
}
