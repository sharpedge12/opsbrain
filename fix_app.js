const fs = require('fs');

let content = fs.readFileSync('frontend/src/App.tsx', 'utf8');

// The original UI used custom shadows and borders for the floating input.
// Let's refine it to be completely flat with just the border, matching Claude.

content = content.replace(
    'className="absolute bottom-0 w-full bg-gradient-to-t from-[#ffffff] via-[#ffffff] to-transparent pt-10 pb-6 px-4 md:px-6"',
    'className="absolute bottom-0 w-full bg-gradient-to-t from-[#ffffff] via-[#ffffff] to-transparent pt-10 pb-6 px-4 md:px-6"'
);

// Update user message background
content = content.replace(
    'className="bg-[#f9f9f8] px-5 py-3.5 rounded-2xl rounded-tr-sm',
    'className="bg-[#f3f2ee] px-5 py-3.5 rounded-2xl rounded-tr-sm'
);

// Remove the background from the floating input
content = content.replace(
    'className="flex flex-col bg-[#f9f9f8] border border-[#e5e3db] rounded-2xl p-1.5 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#e5e3db] focus-within:border-[#d97757]/40 shadow-sm transition-all duration-200"',
    'className="flex flex-col bg-[#f3f2ee] border border-[#e5e3db] rounded-2xl p-1.5 focus-within:bg-white focus-within:ring-1 focus-within:ring-[#e5e3db] focus-within:border-[#e5e3db] transition-all duration-200"'
);

// Fix the new chat empty state
content = content.replace(
    'className="p-4 bg-white border border-[#e5e3db] hover:border-[#d97757]/40 hover:bg-[#FFFBF9] hover:shadow-sm rounded-xl cursor-pointer text-left transition-all duration-200"',
    'className="p-4 bg-[#ffffff] border border-[#e5e3db] hover:bg-[#f9f9f8] rounded-xl cursor-pointer text-left transition-all duration-200"'
);

// Update avatar styling to remove border
content = content.replace(
    'Avatar className="w-8 h-8 rounded-lg shrink-0 mt-0.5 border border-[#e5e3db] shadow-sm bg-[#ffffff]"',
    'Avatar className="w-8 h-8 rounded-lg shrink-0 mt-0.5 border border-[#e5e3db] bg-[#ffffff]"'
);

fs.writeFileSync('frontend/src/App.tsx', content);
