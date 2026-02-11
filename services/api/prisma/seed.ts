import { PrismaClient } from "@prisma/client";
import { sampleContentPack } from "@transit/shared";

const prisma = new PrismaClient();

const now = new Date();

const revealPolicy = {
  opponents: "fuzzy",
  delaySeconds: 120,
  fuzzMeters: 250,
  windows: [],
  perPlayer: {},
  perTeam: {}
};

const seedUsers = async () => {
  const users = await Promise.all([
    prisma.user.upsert({
      where: { email: "alex@example.com" },
      update: { displayName: "Alex" },
      create: { email: "alex@example.com", displayName: "Alex" }
    }),
    prisma.user.upsert({
      where: { email: "blair@example.com" },
      update: { displayName: "Blair" },
      create: { email: "blair@example.com", displayName: "Blair" }
    }),
    prisma.user.upsert({
      where: { email: "casey@example.com" },
      update: { displayName: "Casey" },
      create: { email: "casey@example.com", displayName: "Casey" }
    })
  ]);

  await Promise.all(
    users.map((user) =>
      prisma.playerProfile.upsert({
        where: { userId: user.id },
        update: {
          handle: user.displayName.toLowerCase(),
          timezone: "UTC"
        },
        create: {
          userId: user.id,
          handle: user.displayName.toLowerCase(),
          timezone: "UTC"
        }
      })
    )
  );

  return users;
};

const createLobbyWithMembers = async (code: string, createdBy: string, userIds: string[]) => {
  return prisma.lobby.create({
    data: {
      code,
      createdBy,
      members: {
        create: userIds.map((userId, index) => ({
          userId,
          role: index === 0 ? "gm" : "player"
        }))
      }
    },
    include: { members: true }
  });
};

const createRulesets = async () => {
  const tagAcross = await prisma.ruleset.create({
    data: {
      name: "Tag Across Transit Preset",
      version: 1,
      mode: "tag_across_transit",
      data: {
        mode: "tag_across_transit",
        tagAcrossTransit: {
          headStartSeconds: 2700,
          vetoLockoutSeconds: 1800,
          powerupCostCoins: 250,
          powerupTypes: ["DOUBLE_NEXT_REWARD", "DOUBLE_NEXT_VETO", "TRACKER_OFF_X_MIN"],
          tagRadiusMeters: 50,
          tagDwellSeconds: 10,
          revealPolicy,
          transportCostModel: "NONE",
          transportCostPerMinuteCoins: 0,
          transportCostPerBoardingCoins: 0,
          runnerRotation: "AFTER_TAG",
          winLocations: [],
          winCondition: "REACH_DESTINATION",
          roundTimeLimitSeconds: 14400,
          allowPowerupStacking: false,
          allowNegativeCoins: false
        }
      }
    }
  });

  const hideSeekRail = await prisma.ruleset.create({
    data: {
      name: "Hide + Seek Rail Only",
      version: 1,
      mode: "hide_seek",
      data: {
        mode: "hide_seek",
        hideSeek: {
          hideLeadSeconds: 9000,
          roamRadiusMeters: 805,
          foundRadiusMeters: 45,
          dwellSeconds: 8,
          questionCategories: [
            { id: "geography", coinReward: 40, cooldownSeconds: 1800 },
            { id: "transit", coinReward: 50, cooldownSeconds: 1800 }
          ],
          categoryCooldownSeconds: 1800,
          precisionCategoryCooldownSeconds: 2400,
          transportConstraints: "RAIL_ONLY",
          curseCatalog: [
            {
              id: "curse_immobile",
              effectType: "SEEKER_IMMOBILE_SECONDS",
              baseDurationSeconds: 45,
              baseCostCoins: 150,
              severityMultiplierPerPip: 0.25
            },
            {
              id: "curse_no_transit",
              effectType: "SEEKER_NO_TRANSIT_X_MIN",
              baseDurationSeconds: 180,
              baseCostCoins: 180,
              severityMultiplierPerPip: 0.2
            }
          ],
          responseTimeoutSeconds: 120,
          localityThresholdMeters: 1000,
          allowNegativeCoins: false
        }
      }
    }
  });

  const hideSeekAny = await prisma.ruleset.create({
    data: {
      name: "Hide + Seek Any Transit",
      version: 1,
      mode: "hide_seek",
      data: {
        mode: "hide_seek",
        hideSeek: {
          hideLeadSeconds: 9000,
          roamRadiusMeters: 805,
          foundRadiusMeters: 45,
          dwellSeconds: 8,
          questionCategories: [
            { id: "geography", coinReward: 40, cooldownSeconds: 1800 },
            { id: "transit", coinReward: 50, cooldownSeconds: 1800 }
          ],
          categoryCooldownSeconds: 1800,
          precisionCategoryCooldownSeconds: 2400,
          transportConstraints: "ANY_TRANSIT",
          curseCatalog: [
            {
              id: "curse_immobile",
              effectType: "SEEKER_IMMOBILE_SECONDS",
              baseDurationSeconds: 45,
              baseCostCoins: 150,
              severityMultiplierPerPip: 0.25
            },
            {
              id: "curse_no_transit",
              effectType: "SEEKER_NO_TRANSIT_X_MIN",
              baseDurationSeconds: 180,
              baseCostCoins: 180,
              severityMultiplierPerPip: 0.2
            }
          ],
          responseTimeoutSeconds: 120,
          localityThresholdMeters: 1000,
          allowNegativeCoins: false
        }
      }
    }
  });

  const classicTag = await prisma.ruleset.create({
    data: {
      name: "Classic Tag",
      version: 1,
      mode: "classic_tag",
      data: {
        mode: "classic_tag",
        classicTag: {
          tagRadiusMeters: 30,
          dwellSeconds: 5,
          safeZones: [],
          safeTimeSeconds: 5,
          freezeTimeSeconds: 3,
          allowCoinMiniChallenges: true,
          allowNegativeCoins: false
        }
      }
    }
  });

  return { tagAcross, hideSeekRail, hideSeekAny, classicTag };
};

const createContentPack = async () => {
  return prisma.contentPack.create({
    data: {
      name: sampleContentPack.name,
      data: sampleContentPack
    }
  });
};

const createDemoMatch = async (params: {
  rulesetId: string;
  mode: "tag_across_transit" | "hide_seek" | "classic_tag";
  lobbyId: string;
}) => {
  return prisma.match.create({
    data: {
      lobbyId: params.lobbyId,
      mode: params.mode,
      timezone: "UTC",
      state: "planned",
      rulesetId: params.rulesetId,
      rulesetVersion: 1,
      seed: `seed_${params.mode}_${now.getTime()}`,
      revealPolicy
    }
  });
};

const resetTables = async () => {
  await prisma.coinLedger.deleteMany();
  await prisma.eventLog.deleteMany();
  await prisma.action.deleteMany();
  await prisma.locationPing.deleteMany();
  await prisma.team.deleteMany();
  await prisma.match.deleteMany();
  await prisma.lobbyMember.deleteMany();
  await prisma.lobby.deleteMany();
  await prisma.contentPack.deleteMany();
  await prisma.ruleset.deleteMany();
};

const main = async () => {
  await resetTables();
  const users = await seedUsers();
  const userIds = users.map((user) => user.id);

  const tagLobby = await createLobbyWithMembers("TAG123", users[0].id, userIds);
  const hideLobby = await createLobbyWithMembers("HIDE45", users[0].id, userIds);
  const classicLobby = await createLobbyWithMembers("CLS789", users[0].id, userIds);

  const rulesets = await createRulesets();
  await createContentPack();

  await createDemoMatch({
    rulesetId: rulesets.tagAcross.id,
    mode: "tag_across_transit",
    lobbyId: tagLobby.id
  });
  await createDemoMatch({
    rulesetId: rulesets.hideSeekRail.id,
    mode: "hide_seek",
    lobbyId: hideLobby.id
  });
  await createDemoMatch({
    rulesetId: rulesets.classicTag.id,
    mode: "classic_tag",
    lobbyId: classicLobby.id
  });

  // Keep the second hide+seek ruleset available in ruleset catalog.
  void rulesets.hideSeekAny;
};

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
