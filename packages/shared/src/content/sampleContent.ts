import { ContentPack } from "../schemas/content";

const challengePrompts = [
  "Find a public clock and record the exact time shown.",
  "Ride any transit line for at least two stops.",
  "Take a photo of a bridge or overpass.",
  "Locate a street with a food-related name.",
  "Visit a park and note the name of a native plant you see.",
  "Capture a photo of a sculpture or monument.",
  "Find a place offering free drinking water.",
  "Identify a building older than 50 years (sign or plaque proof).",
  "Find a map posted at a station or stop and take a photo.",
  "Listen to a live street performance and record 10 seconds of audio.",
  "Locate a bike-share station and record the station ID.",
  "Find a public library and photograph the entrance.",
  "Visit a market or grocery store and note a local product.",
  "Reach a transit hub with at least 3 lines.",
  "Find a public mural and take a selfie with it.",
  "Locate a transit ticket machine and record its model number.",
  "Walk across a plaza or square and record the name.",
  "Find a building with a rooftop garden (sign or visible proof).",
  "Spot a landmark visible from a train window and describe it.",
  "Reach a station in a different neighborhood or district.",
  "Find a cafe and ask for the busiest hour today.",
  "Locate a historic marker and read its title.",
  "Find a bus stop with a digital arrival board and take a photo.",
  "Record a short clip of an arriving train or bus.",
  "Locate a river or waterfront and take a photo.",
  "Find a transit stop named after a person and record the name.",
  "Identify a public art installation that is interactive.",
  "Find a staircase with at least 50 steps and climb it.",
  "Locate a station with an accessibility elevator and take a photo.",
  "Find a street with three consecutive trees in planters."
];

const questionTemplates = [
  "Is the hider within 1 km of a river or waterfront?",
  "Is the hider within 500 m of a park or green space?",
  "Is the hider north of the city center?",
  "Is the hider south of the city center?",
  "Is the hider within 1 km of a major transit hub?",
  "Is the hider within 300 m of a bridge?",
  "Is the hider in a commercial district?",
  "Is the hider in a residential area?",
  "Is the hider within 500 m of a museum or gallery?",
  "Is the hider within 1 km of a stadium or arena?",
  "Is the hider within 400 m of a university campus?",
  "Is the hider within 300 m of a library?",
  "Is the hider in the same borough or district as the seekers?",
  "Is the hider within 200 m of a transit stop?",
  "Is the hider on the east side of the river?",
  "Is the hider on the west side of the river?",
  "Is the hider within 500 m of a hospital?",
  "Is the hider within 500 m of a shopping center?",
  "Is the hider within 1 km of an airport or airfield?",
  "Is the hider within 250 m of a school?",
  "Is the hider above ground level?",
  "Is the hider inside a public building?",
  "Is the hider outdoors right now?",
  "Is the hider within 300 m of a place of worship?",
  "Is the hider within 600 m of a theater or cinema?",
  "Is the hider within 500 m of a sports field or court?",
  "Is the hider within 500 m of a market or grocery store?",
  "Is the hider within 300 m of a major intersection?",
  "Is the hider within 800 m of a ferry terminal?",
  "Is the hider within 1 km of a main train station?",
  "Is the hider within 500 m of a bike-share station?",
  "Is the hider within 1 km of a highway or expressway?",
  "Is the hider within 500 m of a monument?",
  "Is the hider within 400 m of a government building?",
  "Is the hider in a neighborhood known for nightlife?",
  "Is the hider within 350 m of a public square?",
  "Is the hider within 400 m of a fire station?",
  "Is the hider within 500 m of a police station?",
  "Is the hider within 700 m of a river crossing?",
  "Is the hider within 600 m of a hotel?",
  "Is the hider within 300 m of a playground?",
  "Is the hider within 1 km of a tourist attraction?",
  "Is the hider within 400 m of a community center?",
  "Is the hider within 800 m of a bus terminal?",
  "Is the hider within 300 m of a post office?",
  "Is the hider within 500 m of an emergency entrance?",
  "Is the hider within 350 m of a transit depot?",
  "Is the hider within 500 m of a public pool?",
  "Is the hider within 1 km of a landmark tower?",
  "Is the hider within 500 m of a waterfront promenade?"
];

const validationCycle = [
  "photo_upload",
  "self_certify",
  "manual_approve",
  "qr_scan",
  "video_upload"
] as const;

const categories = [
  { id: "geography", name: "Geography", coinReward: 40, cooldownSeconds: 1800 },
  { id: "proximity", name: "Proximity", coinReward: 50, cooldownSeconds: 1800 },
  { id: "district", name: "District", coinReward: 45, cooldownSeconds: 1800 },
  { id: "landmark", name: "Landmark", coinReward: 55, cooldownSeconds: 1800 },
  { id: "transit", name: "Transit", coinReward: 50, cooldownSeconds: 1800 }
];

export const sampleContentPack: ContentPack = {
  id: "content_sample_pack",
  name: "Sample Transit Pack",
  version: 1,
  challenges: challengePrompts.map((prompt, index) => ({
    id: `ch_${index + 1}`,
    prompt,
    rewardCoins: 100 + (index % 5) * 25,
    timeBonusSeconds: (index % 3) * 120,
    tags: ["sample", "transit"],
    validationType: validationCycle[index % validationCycle.length],
    requirements: {}
  })),
  questions: questionTemplates.map((template, index) => ({
    id: `q_${index + 1}`,
    category: categories[index % categories.length].id,
    template,
    answerType: "yes_no",
    cooldownSeconds: 1800,
    noRepeatPerRound: true
  })),
  questionCategories: categories,
  powerUps: [
    {
      id: "pwr_double_reward",
      name: "Double Reward",
      type: "DOUBLE_NEXT_REWARD",
      costCoins: 250,
      parameters: { multiplier: 2 }
    },
    {
      id: "pwr_double_veto",
      name: "Double Veto Lockout",
      type: "DOUBLE_NEXT_VETO",
      costCoins: 250,
      parameters: { multiplier: 2 }
    },
    {
      id: "pwr_tracker_off",
      name: "Tracker Shield",
      type: "TRACKER_OFF_X_MIN",
      costCoins: 250,
      parameters: { minutes: 10 }
    }
  ],
  curses: [
    {
      id: "curse_immobile",
      name: "Freeze Frame",
      effectType: "SEEKER_IMMOBILE_SECONDS",
      costCoins: 150,
      baseDurationSeconds: 45,
      parameters: { seconds: 45 }
    },
    {
      id: "curse_no_transit",
      name: "No Transit Window",
      effectType: "SEEKER_NO_TRANSIT_X_MIN",
      costCoins: 180,
      baseDurationSeconds: 180,
      parameters: { minutes: 3 }
    },
    {
      id: "curse_slow_mode",
      name: "Slow Mode",
      effectType: "SEEKER_SLOW_MODE",
      costCoins: 120,
      baseDurationSeconds: 120,
      parameters: { maxMetersPerSecond: 1.5 }
    }
  ]
};
