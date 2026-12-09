// Writes THEME-PROMPT.md and PROVIDER-PROMPT.md from the same prompts the app copies.
global.window = {};
require('../renderer/theme-prompt.js');
require('../renderer/provider-prompt.js');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const dark = require('../renderer/themes/dark.json');

const theme = window.WPThemePrompt.buildThemePrompt(dark);
const prov = window.WPProviderPrompt.buildProviderPrompt();

fs.writeFileSync(path.join(root, 'THEME-PROMPT.md'), `# Make your own Package Partner theme with AI

Use this with any AI chat (Claude, ChatGPT, Gemini, and so on).

1. Copy everything in the box below.
2. Paste it into your AI chat and change the **MY THEME IDEA** line to your vibe, for example *"80s arcade"*, *"deep sea submarine"*, *"cozy coffee shop"* or *"surprise me"*.
3. Copy the JSON the AI sends back.
4. In Package Partner, click **Themes**, paste it into the box at the bottom and click **Import theme**.

You can also get this same prompt inside the app: **Themes → Copy AI prompt**.

Want to share your theme? In the Themes window click **Copy current theme** and post the JSON anywhere. Anyone can import it the same way.

\`\`\`text
${theme}
\`\`\`

## Tips

- Not happy with it? Tell the AI what to change ("make the bars ring style", "darker map", "more readable text") and import the new reply.
- Imported themes are saved in \`%APPDATA%\\Package Partner\\themes\`. Click **Open themes folder** in the Themes window to find them.
- For safety, Package Partner checks every theme: colors must be real color codes, and custom CSS can't load anything from the internet.
`);

fs.writeFileSync(path.join(root, 'PROVIDER-PROMPT.md'), `# Connect any tracking service with AI

Package Partner works with Ship24 and 17TRACK out of the box. For any other tracking API, an AI can write the setup for you.

1. Copy everything in the box below.
2. Paste it into your AI chat and replace the line in brackets with the service name and a link to its API docs (or paste the docs).
3. In Package Partner open **Settings → Tracking service → Custom**, paste the reply and click **Use this config**.
4. Paste that service's API key, click **Save key**, type a real tracking number and click **Test**.

You can also get this same prompt inside the app: **Settings → Custom → Copy AI prompt**.

\`\`\`text
${prov}
\`\`\`
`);
console.log('prompts written');
