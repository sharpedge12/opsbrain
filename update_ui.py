import re

with open("frontend/src/App.tsx", "r") as f:
    content = f.read()

# Replace the background color hex codes to exactly match Claude's layout
replacements = {
    "bg-[#FDFCF6]": "bg-[#ffffff]", # Claude uses pure white for the main chat area
    "bg-[#F3F1EC]": "bg-[#f9f9f8]", # Claude uses a very subtle cream for the sidebar and user messages
    "border-[#E5DFD2]": "border-[#e5e3db]", # Claude border color
    "border-[#EAE6DF]": "border-[#e5e3db]",
    "bg-[#EAE6DF]": "bg-[#ecece5]", # Hover states
    "bg-[#E1DCD2]": "bg-[#e2e2dd]",
    "text-[#2A2A28]": "text-[#1a1915]", # Claude text color is slightly darker
    "bg-[#D97757]": "bg-[#d97757]", # Claude brand orange/rust color
    "text-[#8B857A]": "text-[#8c8a81]", # Muted text
}

for old, new in replacements.items():
    content = content.replace(old, new)

with open("frontend/src/App.tsx", "w") as f:
    f.write(content)
