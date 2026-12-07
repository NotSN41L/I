# Prompt for another AI: one JSON file per game

Paste the prompt below into the other AI, one game at a time (or give it a list).
It asks for the same fields the Steam library already understands, so the JSON
drops straight into the game data the site loads.

---

You are writing catalogue data for a browser game portal. For each game I name,
return ONE JSON object and nothing else — no prose, no markdown fences.

Schema (all keys required unless marked optional):

{
  "name": "Exactly the game's public name, no version numbers unless the site uses them",
  "description": "One or two sentences, 90-190 characters, plain text, no marketing words like 'epic'",
  "category": "One of: Action, Adventure, Arcade, Driving, Fighting, Horror, Platformer, Puzzle, Racing, Rhythm, RPG, Sandbox, Shooter, Simulation, Sports, Strategy, Survival, Other",
  "tags": ["two to four short tags, title case, no duplicates"],
  "developer": "Studio or original author, or 'Unknown'",
  "year": "4-digit release year as a string, or 'Unknown'",
  "cover": "https://... direct image URL if you are certain it exists, otherwise ''",
  "url": "The playable address if I gave you one, otherwise ''",
  "featured": false,
  "iframe": false
}

Rules:
1. Never invent a URL. If you do not know a working playable link, use "".
2. Never invent a cover URL. A wrong image is worse than no image.
3. description must describe what the player actually does, not the genre label.
4. If the game is a mod, say what it mods in the description.
5. Keep every string ASCII except names that genuinely need accents.
6. Output valid JSON: double quotes, no trailing commas, no comments.
7. If I give you several games, return a JSON array of these objects instead.

Example:

{"name":"Geometry Dash 2.209","description":"Run, jump and fly through spike-filled levels timed to the music, with the full level editor included.","category":"Rhythm","tags":["Editor","Single player","Hard"],"developer":"RobTop","year":"2024","cover":"","url":"","featured":true,"iframe":false}
