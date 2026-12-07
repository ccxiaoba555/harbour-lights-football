// Harbour Lights Football: every number that tunes the game lives here.
// Field is 1280x720; the pitch sits inside it with stands around it.
export const FIELD_W = 1280;
export const FIELD_H = 720;

// Pitch rectangle (the grass) and the goal mouths on its short ends.
export const PITCH = { x: 96, y: 96, w: 1088, h: 528 };
export const GOAL_HALF = 72; // half the height of a goal mouth
export const GOAL_DEPTH = 26;
export const CROSSBAR_Z = 30; // a ball higher than this over the line sails over the bar

// A match is 180 real seconds and the clock shows it as 90 match minutes.
export const MATCH_REAL_SECONDS = 180;
export const MATCH_CLOCK_SECONDS = 5400; // 90:00
export const HALF_REAL_SECONDS = MATCH_REAL_SECONDS / 2;

export const STEP = 1 / 60;

// Players: how fast they run, how far they reach, how stamina works.
export const PLAYER_RADIUS = 13;
export const WALK_SPEED = 168;
export const SPRINT_SPEED = 246;
export const SPRINT_DRAIN = 24; // stamina per second while sprinting
export const STAMINA_REGEN = 11; // per second while not sprinting
export const LOW_STAMINA = 28; // below this a player runs at TIRED_SPEED_FACTOR
export const TIRED_SPEED_FACTOR = 0.82;
export const CONTROL_RADIUS = 24; // a loose ball this close is trapped
export const TACKLE_RADIUS = 30; // wider than the 24px players are kept apart, so a tackle can land
export const TACKLE_COOLDOWN = 0.9;

// The ball: friction, fastest kick, how high a charged shot rises.
export const BALL_RADIUS = 8;
export const BALL_FRICTION = 0.985; // per step at 60 Hz
export const BALL_STOP = 12; // below this speed the ball is still
export const PASS_SPEED = 430;
export const SHOT_BASE_SPEED = 540;
export const SHOT_CHARGE_SPEED = 420;
export const SHOT_CHARGE_TIME = 0.85; // seconds holding X to reach full power
export const GRAVITY_Z = 340; // pulls a risen ball back down
export const MAX_SHOT_RISE = 46;

// Goalkeeper: how fast he shuffles, how fast he dives, how far he reaches.
export const GK_SHUFFLE_SPEED = 150;
export const GK_DIVE_SPEED = 240;
export const GK_SAVE_RADIUS = 26;
export const GK_CATCH_SPEED = 300; // a ball slower than this is caught, not parried

// AI: how close a presser gets before tackling, how far a shooter dares.
export const AI_PRESS_DISTANCE = 150;
export const AI_SHOOT_DISTANCE = 280;
export const AI_PASS_WHEN_PRESSED = 46; // a presser this close forces a pass
export const AI_REACTION = 0.12; // seconds between AI decisions

// Teams. Ember Rovers are the player's reds; Tide Blues are the AI blues.
export const TEAMS = [
  {
    name: 'Ember Rovers',
    short: 'EMB',
    shirt: '#e8442e',
    shirtDark: '#a92c1c',
    shorts: '#ffffff',
    socks: '#e8442e',
    skin: ['#f2c79b', '#e8b07e', '#c98d5f', '#8a5a34', '#f7d7b0'],
  },
  {
    name: 'Tide Blues',
    short: 'TID',
    shirt: '#2456d8',
    shirtDark: '#173a94',
    shorts: '#ffffff',
    socks: '#2456d8',
    skin: ['#f2c79b', '#e8b07e', '#c98d5f', '#8a5a34', '#f7d7b0'],
  },
];

// Shirt numbers and names for the five-a-side squads. Original names, our own.
export const SQUADS = [
  [
    { num: 1, role: 'GK', name: 'Ash', home: [0.10, 0.50] },
    { num: 4, role: 'DF', name: 'Bram', home: [0.26, 0.24] },
    { num: 5, role: 'DF', name: 'Cole', home: [0.26, 0.76] },
    { num: 8, role: 'MF', name: 'Diaz', home: [0.46, 0.32] },
    { num: 10, role: 'MF', name: 'Fenn', home: [0.46, 0.68] },
    { num: 9, role: 'FW', name: 'Rook', home: [0.60, 0.50] },
  ],
  [
    { num: 1, role: 'GK', name: 'Vale', home: [0.90, 0.50] },
    { num: 3, role: 'DF', name: 'Nils', home: [0.74, 0.24] },
    { num: 6, role: 'DF', name: 'Okafor', home: [0.74, 0.76] },
    { num: 7, role: 'MF', name: 'Petrov', home: [0.54, 0.32] },
    { num: 11, role: 'MF', name: 'Sato', home: [0.54, 0.68] },
    { num: 9, role: 'FW', name: 'Marsh', home: [0.40, 0.50] },
  ],
];

// localStorage key for the best (biggest winning margin) result.
export const BEST_KEY = 'harbour-lights-football-best';
