const fs = require("fs");
const s = fs.readFileSync("src/i18n/locales/en.json", "utf8");

let stack = [];
let inString = false;
let escaped = false;

for (let i = 0; i < s.length; i++) {
    const c = s[i];

    if (inString) {
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === '"') inString = false;
        continue;
    }

    if (c === '"') {
        inString = true;
    } else if (c === "{" || c === "[") {
        stack.push({
            type: c,
            line: s.slice(0, i).split("\n").length,
            position: i
        });
    } else if (c === "}" || c === "]") {
        const last = stack.pop();

        if (!last || (last.type === "{" && c !== "}") || (last.type === "[" && c !== "]")) {
            console.log("MISMATCH at line:", s.slice(0, i).split("\n").length);
            console.log("Unexpected character:", c);
            console.log("Previous opening:", last);
            process.exit(1);
        }
    }
}

console.log("Unclosed brackets:", stack);

try {
    JSON.parse(s);
    console.log("JSON is valid");
} catch (e) {
    console.log("JSON error:", e.message);
}
