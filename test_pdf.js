import fs from 'fs';

async function testPdfParsing() {
    console.log("📄 Testing PDF Parsing Library...");

    try {
        const pdf = await import("pdf-parse/lib/pdf-parse.js");
        console.log("✅ Library 'pdf-parse' imported successfully.");

        if (typeof pdf.default === 'function') {
            console.log("✅ Main function is available.");
            console.log("🎉 Verification Passed: Library is ready to use.");
        } else {
            console.error("❌ Verification Failed: Main function missing.");
        }

    } catch (error) {
        console.error("❌ PDF Parsing Library Check Failed:", error);
    }
}

testPdfParsing();
