import csv
from collections import defaultdict

with open('data/raw_data.csv', newline='', encoding='utf-8') as f:
    rows = list(csv.DictReader(f))

# Parse rosters
with open('data/rosters_raw.csv', newline='', encoding='utf-8') as f:
    grid = list(csv.reader(f))

def extract_block(row_start, row_end, col_teams):
    teams = {}
    for col, team_name in col_teams.items():
        players = []
        for r in range(row_start, row_end + 1):
            if r < len(grid) and col < len(grid[r]):
                val = ' '.join(grid[r][col].split())
                if val and val not in ('Royals', 'Firebirds', 'Gladiators', 'Strikers'):
                    players.append(val)
        teams[team_name] = players
    return teams

rosters = {
    ('SKM -2', 'Female'): extract_block(2, 10, {0: 'Gladiators', 1: 'Firebirds', 3: 'Royals'}),
    ('SKM -2', 'Male'): extract_block(2, 12, {6: 'Royals', 8: 'Gladiators', 10: 'Strikers', 12: 'Firebirds'}),
    ('SKM -1', 'Female'): extract_block(15, 24, {0: 'Firebirds', 1: 'Strikers'}),
    ('SKM -1', 'Male'): extract_block(15, 26, {7: 'Royals', 8: 'Gladiators', 10: 'Strikers', 11: 'Firebirds'}),
    ('SPL-8', 'Female'): extract_block(29, 37, {0: 'Royals', 1: 'Firebirds', 2: 'Gladiators', 3: 'Strikers'}),
    ('SPL-8', 'Male'): extract_block(29, 40, {6: 'Royals', 7: 'Firebirds', 9: 'Strikers', 10: 'Gladiators'}),
}

# Build lookup from (season, category, normalized_player) -> team
# Also apply known roster spelling aliases ONLY for lookup
alias_map = {
    'anu bagadiya': 'anu bagadia',
    'aesha rami': 'aaesha rami',
    'ashit bhavsar': 'ashit',
    'minaxi dhariya': 'minaxi dharia',
    'rakesh dhariya': 'rakesh dharia',
    'subhash dve': 'subhash dave',
    'sujal hatkar': 'sujal hatakar',
    'suyash jaysingh hatakar': 'suyash jaysingh hatkar',
    'yashvi': 'yashvi shah',
    'yug rajen shah': 'yug shah',
}

player_team = {}
for (season, cat), tdict in rosters.items():
    for team, plist in tdict.items():
        for p in plist:
            k = p.lower()
            k = alias_map.get(k, k)
            player_team[(season, cat, k)] = team
            player_team[(season, cat, p.lower())] = team

# Check match grouping in SKM -2, SKM -1, SPL-8
for season in ['SKM -2', 'SKM -1', 'SPL-8']:
    for cat in ['Female', 'Male']:
        srows = [(i+2, r) for i, r in enumerate(rows) if (r['Match'] == season or (season=='SPL-8' and i+2 > 700 and i+2 < 900 and r['Match']=='SPL-7')) and r['Category'] == cat]
        teams_seq = []
        for ln, r in srows:
            p = ' '.join(r['Player'].split()).lower()
            t = player_team.get((season, cat, p), '?')
            if not teams_seq or teams_seq[-1][0] != t:
                teams_seq.append([t, 1, ln, ln])
            else:
                teams_seq[-1][1] += 1
                teams_seq[-1][3] = ln
        print(f'=== {season} {cat} ({len(srows)} rows) ===')
        for seg in teams_seq:
            print(f'  Team {seg[0]:12s}: {seg[1]:2d} players (rows {seg[2]}..{seg[3]})')

