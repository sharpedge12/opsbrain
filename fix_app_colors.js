const fs = require('fs');

let content = fs.readFileSync('frontend/src/App.tsx', 'utf8');

// Replace the main wrapper font to use Claude's typical system font stack without the selection overriding
content = content.replace(
    'className="flex h-screen bg-[#ffffff] text-[#1a1915] font-sans antialiased overflow-hidden selection:bg-[#e5e3db] selection:text-[#1a1915]"',
    'className="flex h-screen bg-[#ffffff] text-[#1a1915] font-sans antialiased overflow-hidden selection:bg-[#d97757]/20"'
);

// Fix AI text formatting - completely remove prose blocks and just use standard text
content = content.replace(
    'className="prose prose-sm md:prose-base max-w-none text-[#1a1915] prose-p:leading-[1.6] prose-p:mb-4 prose-a:text-[#d97757] prose-a:no-underline hover:prose-a:underline prose-code:text-[#d97757] prose-code:bg-[#f9f9f8] prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded-md prose-pre:bg-[#f9f9f8] prose-pre:text-[#1a1915] prose-pre:border prose-pre:border-[#e5e3db] prose-pre:rounded-xl"',
    'className="prose prose-sm md:prose-base max-w-none text-[#1a1915] prose-p:leading-[1.6] prose-p:mb-4 prose-a:text-[#1a1915] prose-a:underline hover:prose-a:opacity-80 prose-code:text-[#1a1915] prose-code:bg-[#f3f2ee] prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded-md prose-pre:bg-[#f3f2ee] prose-pre:text-[#1a1915] prose-pre:border prose-pre:border-[#e5e3db] prose-pre:rounded-xl"'
);

fs.writeFileSync('frontend/src/App.tsx', content);
