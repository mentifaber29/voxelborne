import { boatBackWanted, fetchBoatBack } from "./boatBack";
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { MAX_SHOT_DISTANCE, carriesBow, holdsBowAndArrows, lineToTarget, neutralInLine, shoot } from "./archery";
import { bowHeldBack } from "./bowLock";
import { REPLACEABLE, place } from "./blocks";
import { jumpClickOnWallTop, wallJumpKnobs } from "./wallJump";
import { armUp, armingPlan } from "./armUp";
import { MAKE_SWORD_MS, axeSwordWanted, boundedBySwordBreak, brokeLately, makeAxeSword, rearm, watchWeaponBreak } from "./rearm";
import { swordKnobs } from "./swordBreak";
import { blazeRimStepMs, sprintWayClear, stepBackFromEdge, stepOffBlazeRim, stepOutOfThePush } from "./edge";
import { enderRimKnobs } from "./enderRim";
import { blowsCarryOver, PUSH_MOBS_WITHIN, pushCarriesOver, pushClearPointBack, shooterAcrossDrop, unsafeDrop, walkableBackFrom } from "./fightEdge";
import { GUARD_RANGE, type MeleeShieldOptions, type ShieldKind, arrowHeardOnly, burstDue, carriesShield, drawingAt, endGuard, fightMeleeWithShield, guardAtReaction, guardUp, fightWithShield, forgetGuard, guardStep, guardWithShield, faceShot, heardShotFrom, heardTurnOnly, incomingProjectile, isProjectile, letGoOfJump, readyShield, RIM_BLAZE_RANGE, RIM_SHOT_RANGE, rimWatched, shieldFightFor, shieldInOffHand, shieldKind, shieldKnobs, shieldedPlain, shotComing, strike, sweepWouldHit, trackProjectiles, watchRim, watchShieldBreak, noteBlazeShots } from "./shield";
import { COVER_STOOD_MS, answerSalvo, coverAfterSalvo, coverFromBlaze, fireballPerceived, perceivedOnly, perceivedShotKnobs, salvoAtBot, shotHeard, shotHeardFrom, turnToShotHeard, watchBlazeShots, walkOnKnobs } from "./farBlaze";
import { arrowShotHeard, bigShotHeard, bigShotHeardUnseen, heldShotWalks, holdLookRound, projectilePerceived, shotSightKnobs, watchShots } from "./shotSight";
import { RIM_FAR_RANGE, RIM_STAND_REACH, type RimBlaze, blazeAtRim, blazeClearStand, farRimKnobs } from "./blazeRim";
import { attack, chooseWeapon, cooldownMs, swordPossible } from "./combat";
import { ENGAGED_NEAR, NO_WAY_MS, OTHERS_NEAR, OUT_OF_REACH, OutOfReach, SKELETON_KINDS, cycleHeld, cycleStartKnobs, fightShooters, noWayKnobs, shooterAnswer, shooterKnobs, skeletonsAbout, zigzag, type ShooterAnswer, besideBlazeKnobs, blazeCountedLately, cycleHeldByBlaze, defendHeldByBlaze, type BlazeBeside, coverWhileHeld } from "./shooterFight";
import { guarded, sleep, waitFor, withReactionWait, type ActionContext } from "./context";
import { reactionWait } from "./handTake";
import { chooseTool } from "./tools";
import { HELD_WALL_KINDS, KEEP_BRUTE_WITHIN, LEAVE_BRUTE_WITHIN, STAIR_AGAIN_TRIES, bruteWallsKnobs, heldWallsFlight, keepWalls, leaveCut, limitHoldMs, roofAgain, sideMobs, stairAgain, stayInWalls } from "./bruteWalls";
import { ActionError } from "./errors";
import { breathCloudAround, fightSprintingOut, leaveBreath, programWalkingOut } from "./breath";
import { dodgeFireball, fireballComing } from "./fireball";
import { FIRM_GROUND_MS, blastChoreKnobs, blastThreat, describeFloor, floorGivesWay, ghastSightThreat, lastGhastShot, resistanceOf, toFirmGround } from "./blastFloor";
import { noteGhastSeen } from "./ceilingGold";
import { dragonReachAround, leaveDragonReach } from "./dragonReach";
import { portalFightKnobs } from "./dragonFight";
// 11h: a Minecraft 1.21.11 version workaround (dragonSight.ts): the bot shown to the dragon before its first look.
import { SHOW_MS, noteDragonSight, showToDragon, showWanted } from "./dragonSight";
import { CHARGE_REACTION_MS, LEAVE_REACTION_MS, chargeThreat, meetCharge, noteCharge } from "./dragonCharge";
import { FallBreaker } from "./fallBreak";
import { eyesInWater, holdsWater, leaveDownwardColumn, losesAir, pulledDownMs } from "./breathing";
import { chooseFood, eat, lastResortFood, mealEndWhy, mealWhyKnobs } from "./food";
import { tourShotsOnly } from "./fortressTour";
import { EDGE_LOOK_WHOLE_WITHIN, FORBIDDEN, ontoItsBlock, roundPos, runGoal, stopNavigation, supportingCell, cliffEdgeStepCost, deepestDropBeside, lavaBeside } from "./nav";
import { describeEntity, nearbyEntities, type EntityInfo } from "./observe";
import { spareInCell } from "./spareCell";
import { PILLAR_BLOCKS, stepUpOrWhy } from "./pillar";
import { carriedWallBlocks, wallBlock, wallBlockFor } from "./wallBlocks";
import { deathOf, isDead, lastAttacker, neverFought, onFire, recentHits } from "./threats";
import { HandBacks } from "./handBack";
import { reactingOf, reactionGround, setReacting, setTrailClimb } from "./reacting";
import { climbBlocks, mayStandAt, shooterSeeing, witherClimbMax } from "./climbRule";
import { groundUnderBot } from "./placed";
import { SAFE_SIGHT, notSafeToTidy, safetyOf, tidyUp, tidyWanted, tidyWhenSafe } from "./tidy";
import { CHORE_HURT_MS, choreCut } from "./gearDanger";
import { gatherLoot, gatherWanted } from "./loot";
import { KILL_LOOT_MS, killLootNear, killLootUnsafeNow, killLootWanted, pickUpKillLoot } from "./killLoot";
import { CHICKEN_HUNT_MS, chickensWanted, huntChickens } from "./chickens";
import { NETHER_FOOD_MS, netherFoodWanted, takeNetherFood } from "./netherFoodWatch";
import { NETHER_GOLD_MS, netherGoldWanted, takeNetherGold } from "./netherGold";
import { COOK_REACTION_MS, cookWanted, cookWhileSafe, withLoadsLeft } from "./cook";
import { idleHeld } from "./holds";
import { quietInHole } from "./shelterHole";
import { MEET_MS, creeperKnobs, fuseToMeet, kitMeetsCreepers, meetCreeper, watchCreepers } from "./creeper";
import { fastStriker, loneFastAbout, loneFastStriker, standAgainst } from "./loneFast";
import { wolfAnswer, wolfPackKnobs } from "./wolfPack";
import { PAIR_STAND_MS, SPIDERS, spiderInSight, spiderPairAbout, standAgainstPair } from "./spiderPair";
import { NONE_COMING, mineshaftNear, pickaxeFightKnobs, readPickaxeFoes, standPickaxe, type PickaxeRead } from "./pickaxeFight";
import { SILVERFISH_FIGHT_MS, fightSilverfish, silverfishToFight } from "./silverfish";
import { BETTER_SWORD_MS, betterSwordWanted, forgetSwordFailures, makeBetterSword } from "./betterSword";
import { DIAMOND_GEAR_MS, diamondGearWanted, forgetDiamondFailures, makeDiamondGear } from "./diamondGear";
import { EARLY_GEAR_MS, earlyGearWanted, forgetGearFailures, makeEarlyGear } from "./earlyGear";
import { BUCKET_FILL_MS, bucketFillWanted, fillBucket } from "./bucketFill";
import { LEG_LOGS_MS, fetchLegLogs, legLogsWanted } from "./legLogs";
import { LEG_GRAVEL_LIMIT_MS, fetchLegGravel, legGravelWanted } from "./legGravel";
import { SPIDER_HUNT_MS, huntSpider, spidersWanted } from "./spiders";
import { BLAZE_REST_RANGE, blazeRestKnobs, restInBlazeFire } from "./blazeRest";
import { DIG_OUT_MS, digOut, digOutWanted } from "./digOut";
import { EXIT_REACTION_MS, endExitWanted, goHome } from "./endExit";
import { ENDERMAN_HUNT_MS, endermenWanted, huntEnderman, unarmedFor } from "./endermen";
import { ENCOUNTER_QUIET_MS, ENDERMAN_GROUP_NEAR, NOOK_HOLD_MS, angryEndermenKnown, digNook, endermanGroupAnswer, endermanGroupFights, endermanGroupHere, endermanGroupKnobs, endermanKit, nookAgainst, nookDigMs, nookFailed, nookMayAnswer, nookLookupOf, nookPlan, nookSeconds, stepIntoNook, type EndermanGroupAnswer, type NookPlan } from "./endermanGroup";
import { endermanKnown, fightEnderman, mustDropsNear, mustWords, pickUpMustDrops } from "./endermanFight";
import { asideKnobs, asideOthers, asideSwinger, lastSwingOf, noteAside, watchEndermanSwings } from "./enderAside";
import { entityInReach } from "./vanilla";
import { PLAYER_HIT_EVENT, isPlayerFoe, lastPlayerHit, playerHitAnswered, strikeBackDone, strikeBackWhyNot } from "./playerFoe";
import { freeHead, headInWall, headReaction } from "./suffocation";
import { AIR_HURT_WINDOW_MS, airHurtsOf, unansweredAirHurts, watchAirHurts } from "./airHurts";
import { watchDifficulty } from "./difficulty";
import { peacefulNow } from "./peace";
import { airRunningOut, breatheUnderWater, doorRestHold } from "./underwater";
import { airWhy, drowningAtFor } from "./lowWater";
import { boundedAgainstDrowned, drownedWithin, legIntoDrownedWater, waterThreat, withTridentReach } from "./waterThreats";
import { besideTheWayUp, drownedLeftAlone, strikableFromShore, strikeFromShore } from "./drownedReach";
import { endsAtLimit } from "./settle";
import { poisonToCome } from "./poison";
import { WITCHES, WITCH_CLOSE, closeFightGear, witchPoisoned, witchPoisonToCome, WITCH_CLEAR, WITCH_FIGHT_MS, WITCH_FIGHT_SPAN_MS, WITCH_FLIGHTS_MS, WITCH_FLIGHT_MS, fightWitch, witchAnswer, witchKnobs, witchSees, witchStillThrows, witchThrowing, witchesAbout } from "./witch";
import { WITCH_HIDE_RANGE, WITCH_SIGHT, WITCH_THROW, pastWitch, pickWitchRefuge, witchRoomReader, witchWaysKnobs, witchesSightOf } from "./witchWays";
import { FAST_LOSS, FAST_LOSS_MS, healthLost, hurtsWithin, noteWalledCell, reusableCell, walledCells, wallsStanding, watchHealthLoss } from "./breakOff";
import { entityInSight, entityInView } from "./sight";
import { TURN_DEG_PER_TICK, aimAt } from "./aim";
import { WEDGE_TURN_KEEP_TICKS, edgeStepNow, walkHoldsTurn, walkWedgedNow } from "./edgeStep";
import { watchIceKnocks } from "./iceKnock";
import { SHOOT_GHAST_MS, ghastToShoot, shootGhast } from "./ghastBow";
import { BIG_CUBE, CUBES, cubeSize, fightCubes, touchRadius } from "./cubeFight";
import { cubeCutsNoMeal, cubeLetBe, fightLetsBe, letBeKnobs, msCharged, noteStrike, smallCubeAbout, smallCubeAtRim, smallMagmaCube, smallSwarmKnobs, stepWantsCubes, SWARM_RADIUS, swarmFought, SWAT_WITHIN_MS, swatFirst, swatFirstKnobs, swatOnce, swatWeapon, swatWhyNot, swatWith, watchHand, type SwatState } from "./smallCubes";
import { cagePhase, fireIsTheCages, insideCage, salvoWalk } from "./cagePhase";
import { golemFight } from "./golemPhase";
import { trapPhase, trapPhaseKnobs } from "./trapPhase";
import { witherPhase } from "./witherPhase";
import { RUN_FROM, RUN_LIMIT_MS, atRefuge, expectRun, noteRefuge, runExpected, wardenRun, wardenRunKnobs } from "./wardenRun";
import { cityHoldsChores, cityHoldsMeal } from "./cityPass";
import { junkWanted, throwOutJunk } from "./junk";
import { makeRoom, roomWantedBetween, roomWords } from "./makeRoom";
import { afterLavaKnobs, burningWithWaterAtHand, escapeLava, escapeLimitMs, fireWaterAtHand, inLavaNow, putOutFire } from "./lavaEscape";
import { stepOutOfFire, walkToCell } from "./fireWayOut";
import { magmaHoldsBody, standsOnMagmaFloor, stepOffMagma } from "./magmaWayOff";
import { buildAskedAt, float1Knobs, floatingFloorKnobs, floatingWords, liftFloatingRule, standingOnFloating } from "./floatingFloor";
import { atHandStepKnobs, atHandWayOff, stepOffFloating } from "./floatingStep";
import { getOffFloating, WAYS_OFF_MS } from "./floatingWayOut";
import { holdSneakOnMagma, onMagmaNow, sneakingOnMagma } from "./magmaSneak";
import { fightAtHand, holdFightSneak, magmaCutSpares, magmaFightHold, magmaFightKnobs, MAGMA_FIGHTS, releaseFightSneak, STRUCK_MS, type FightWait } from "./magmaFight";
import { hurtingBlockNow, outOfHurtingBlock } from "./hurtingBlock";
import { lavaComingNow, stepFromLava, watchLavaComing } from "./lavaComing";
import { lavaEdgeKnobs } from "./lavaFlow";
import { botAtLava, lavaHurtsOf, unansweredLavaHurt, watchLavaHurts } from "./lavaHurts";
import { LEAVE_RUN_MS, RUN_HELD_MS, RUN_LOOK_MS, RUN_QUIET_MS, RUN_SAY_MS, carriedToLava, leaveRun, leaveRunWhy, noWayOutOfRun } from "./runLip";
import { hitBackBesideStanding } from "./ghastShield";
import { burstTakesTheStand } from "./ghastHitBack";
import { SPAN_CUTS, SPAN_GHAST_MS, faceGhastOnSpan, hitBackOnSpan, spanGhastNow, spanShotNoWay } from "./ghastBridge";
import { GHAST_AWAY_MS, HIT_BACK_LIMIT_MS, OPEN_HIT_KEEP, STEP_ASIDE_MS, asideCells, awayFromGhast, ghastAwayWanted, ghastShotHeardToStepFrom, ghastShotToStepFrom, heardShotAnswer, hitBackWhenPinned, isGhastFireball, noteShotAnswered, shotCutsMeal, shotPushesOffEdge, stepAsideFromGhast, walkingNow } from "./ghastDodge";
import { burningMealWanted, pinnedByGhast, watchGhastFire } from "./ghastPin";
import { mealBeforeTurn } from "./mealTurn";
import { mealStartHeld } from "./mealStart";
import { standBackOf, walkingOutNow } from "./foodOutBlazes";
import { spawnerWalkKnobs, spawnerWalkOf, wallsLeftOf } from "./spawnerWalk";
import { callsInFlight } from "./calls";
import { HEAL_HOLD_MS, HEAL_QUIET_MS, NO_SHIELD_PILLAR_PROOF, NO_WALLS_FROM, WALLS_BEYOND, healFirstKnobs, healHold, healHurtMs, healStart, lowNoMeleeWay, noShieldNeed, noShieldNether, noShieldPillarWanted, pillarBegins, spiderEndFirst, type HealRead } from "./healFirst";
import { burnMealKnobs, burnMealWhy, burningAfterLava, fireHurtToComeNow, lavaBurnKnobs, lavaMealWanted, lavaMealWhy, lavaWallsWhy, sinceLavaNow, watchFireTouches } from "./burnMeal";
import { kitRefusal, kitViewOf, netherKitCheck, type NetherKitCheck } from "./netherKit";
import { foodAheadNow, kitAheadOf } from "./netherOut";
import { netherFoodGateOf } from "./netherFirstFood";
import { insidePortal, stepOut } from "./portal";
import { exitRefusalOf, portalOutKnobs } from "./netherExit";
import { watchHead } from "./headGear";
import { BARE_SHOOTERS, BARE_WEIGHT, WALKING_SHOOTERS, careGearOf, cautionOf, standGearOf, type Caution } from "./caution";
import { bedWanted, sleepTheNight, BED_REACTION_MS } from "./nightBed";
import { noteNight } from "./nightWatch";
import { DIG_IN_LEAD, DIG_IN_LEAD_NARROW, DIG_IN_MIN_HEALTH, HEALED_AT, HOLE_HOLD_MS, LOW_DIG_IN_AT, LOW_HOLD_MS, LOW_HOLD_SLACK_MS, POCKET_SLACK_MS, bareNightIn, digIn, digInKnobs, digInsSinceRespawn, earlyPocketWhy, freshRespawn, holdLow, judgeDigIn, judgeLowDigIn, sheltersTonight, sinceRespawn } from "./respawnNight";
import { judgeLowNight, lowHuntKnobs, tooHurtBy, undergroundAt } from "./gatherFood";
import { SEAL_LOOK_MS, SealWatch, cellOf, legWithSeal, type HeelStop, type SealPlan } from "./sealBehind";
import { HEEL_LOOK, heelMoment, narrowAt, stairHeelKnobs, towerApproach, type PlanNode } from "./stairHeel";
import { STALLS_OUT, StallWatch, mobsAtHand } from "./flightStall";
import { ClosingWatch, RIM_CHARGE_NOTE, RIM_QUIET_MS, RIM_REACTION_MS, offTheRim, rimChargeNow } from "./rimCharge";
import { fencedCellKept, fenceKnobs, guardTheRim, holdForTheBlow, pairWaitFor, rimNoStandKnobs, toTheMiddle, watchSwings } from "./rimFence";
import { blowsOn, strikerAtHand, watchBlows } from "./chaseStriker";
import { FLIGHT_STRIKER_MS, strikerToMeet } from "./flightStriker";
import { PIGLIN_KINDS, guardGivesWayTo, piglinGroupFights, piglinKnobs, piglinToStand } from "./piglinPair";
import { CLOSE_AGAIN, KIN_STAND_MS, STAND_KIN, flightFailed, kinToStand, rodsCareOff, shutInStand, standAgainstKin, standKit } from "./kinStand";
import { STUCK_BELOW, passageKnobs, stuckInPassage, type StuckMob } from "./passageFight";
import { ATTACKS_WITHIN_MS, fightInOwnCell, inOwnCell, ownCellFoe, ownCellKnobs, type CellMob, type FlightEnd } from "./ownCell";
import { unnamedHarmAgo, unnamedHarmKnobs } from "./unnamedHarm";
import { STUCK_FIGHT_MS, fightWhereStuck, stuckFightWanted } from "./stuckFight";
import { bodyInWeb, cobwebKnobs } from "./cobweb";
import { DELIBERATE_REACTIONS, STAND_CHAIN_MS, StandWatch, afterCut, cutCrowdAt, cutCrowdKnobs, cutShooterKnobs, purposeEndedAt, shooterCountsAtCut, standPurpose, standingOnPurpose, type StandCarry } from "./hurtStanding";
import { countInventory, normalizeDimension } from "../core/worldState";
import { bunkerSneakWanted } from "./bunkerMiddle";
import { STREAM_SETTLE_MS, atDownstreamEdge, downstreamSide, isDownstreamCell, sideName, streamPushAt, type Lookup as StreamLookup, type Push } from "./streamWalls";
import { FENCE_DIG_MS, KNOCK_STEPS, NO_WAIT_WITHIN, PARTIAL_DIG_MS, WALL_PLANTS, keepsBlocksOut, boxOf, clearWithWeapon, clickWithoutWait, edgeSidesOrdered, fenceBlock, fenceWallKnobs, inCell, knockKnobs, knockStepOf, landingOf, offStandOf, openFencesOf, partialWall, partialWallKnobs, planWalls, roofKnobs, roofOf, roofStepOf, standsIn, wallClickStays, wayOutCells, withinKnockOff, type KnockCells, type RoofCell, type RoofStep, type WallPlan } from "./walls";
import { DEAD_END_PILLAR_CLEAR, backOff, backOffCell, deadEndCellOk, onPillarTop, pillarHealHolds, pillarKnobs, pillarOutOfReach, pillarPlanOf, pillarProof, planPillar, quickPlace } from "./pillarUp";
import { DEAD_END_KINDS, badEndCell, climbFloorBeside, deadEndAheadKnobs, deadEndAheadReader, deadEndBehind, deadEndGroup, deadEndKnobs, type DeadEnd } from "./deadEnd";
import { offBoatTop, ridingBoat, strandedOnBoat } from "./boatDrop";
import { SEAT_HIT_MS, getOutFirst, quietInSeat, seatedNow } from "./mount";
import { bearAnswer } from "./bearAnswer";
import { brutesWeighed } from "./bruteSprint";
import { PERCH_STRUCK_MS, holdOnPerch, perchHoldKnobs } from "./perchHold";
import { TRIDENT_SIGHT, belowFromRest, noteTridentBelow, tridentBelowNow, tridentBelowUnderWay, tridentThrower } from "./tridentSight";
import { LEAVE_NEST_MS, leaveNest, leaveNestWanted } from "./nest";
import { inOutpostZone, leaveOutpost, leaveWanted, outsideOutposts } from "./outpost";
import { PAIR_WITHIN, closeInWanted, cycleKinds, noRestInPillagerSight, pairFlight, pillagerKnobs } from "./pillagers";
import { cycleKindsWithPiglins, cycleTakes } from "./piglinBolts";
import { BASTION_LEAVE_MS, bastionLeaveWanted, leaveBastion, outsideBastions } from "./bastion";
import { BOOM_CLEAR, QUIET_KNOWN, answerWarning, attacksNow, boxAway, deepDarkKnobs, freshWarning, inWarnedReach, quietStartsWithin, readWarden, wardenKnown, wardenWords, warningState } from "./deepDark";
import { LEAVE_MS, QUIET_MS, leaveShriekers, quietAway } from "./deepDarkWalk";
import { stuckBody } from "../core/stuck";
import { ReactionLoops, loopWords } from "./reactionLoop";
import { ReactionLocks, lockKnobs, lockWords } from "./reactionLock";
import { lockMobs, lockNowOf, lockSignsOf, watchLockSigns } from "./reactionLockSigns";
import { WARDEN_AGAIN_MS, WARDEN_CHORES, boomFreeReader, boomStillNear, byWarden, choreHoldText, pickWardenRefuge, walkDistanceReader, wardenDistanceReader, wardenHoldsChores, shriekerSilenced, wardenInBoomReach, wardenWalkOf, wardenWayReader, wardensWeighed } from "./wardenFlight";
import { GO_BELOW_MS, goBelow, goBelowWanted, handsOver } from "./nightBelow";
import { bedRoomKnobs } from "./placeRoom";
import { PUT_OUT_MS, AT_HAND as SPAWNER_AT_HAND, inSpawnerReach, meansOf, outsideSpawners, putOutSpawner, putOutWanted, spawnerKnobs, spawnerWalkCut } from "./spawners";
import { CUT_WEB_MS, LEAVE_WEB_MS, cutOutOfWeb, leaveWebOnFoot, webCutWanted, webLeaveWanted } from "./webCut";
import { programStand, sealedForTick } from "./wallGap";
import { crowdCutCarried, crowdCutWide, flightRead } from "./crowdCut";
import { groupWaterWanted } from "./groupWater";
import { CROWD_AT_HAND, fullKit, inCrowd, kitFights, kitKind, plainCrowd, silverfishCrowd } from "./plainCrowd";
import { FOCUS_EDGE_KEEP, FOCUS_NEAR, FOCUS_SPRINT_MS, WITHER_PAIR_KINDS, focusApplies, WITHER_STALL_SHIELD_MS, WORN_STAND_USES, focusSprints, focusTargetOf, loneWitherStands, pairFocusKnobs, pairReadOf, sprintPoints, stallShieldAt, witherPairFights, witherPairKit, witherPairKnobs } from "./witherPair";
import { deadEndPillarWanted, witherThreeKnobs, witherThreePillars, witherThreeStands } from "./witherThree";
import { witherClimbAfterFlight, witherClimbAtLeg, witherClimbRead, witherClimbUnderRoof } from "./witherClimb";
import { LONE_KINDS, farFromKitLone, farFromLone, loneKitKnobs, loneSkeletonKnobs, loneStriker, skeletonBesideLone, withoutSkeletonBesideLone } from "./loneStriker";
import { caveCellTest, caveWalkGuard, inCaveAt } from "./bareCave";
import { fireCutsReaction, fireKeepsFlightWalls, fireOutInWalls, fireWallsKnobs, flightFireKnobs, manyBlazes, punchOutFireAtFeet, wallsGoingUp, wallsGoingUpOf } from "./wallFire";
import { guardGivesWay } from "./crowdFirst";
import { blazeBlowFrom, hitWasBlow } from "./blazeBlow";
import { WAVE_GROUP, WAVE_KINDS, WAVE_NEAR, WaveBook, passedInWave, retreatGain, trailCells, type OwnWay } from "./zombieWave";
import { AT_WALLS, HOLD_ARRIVE_MS, SHUT_FOR, WALL_HOLD_LONG_MS, holdLimitMs, setWallDrops, setWallHoldEnd, shutRound, shutRoundWithDrops, strikerInside, strikersAtWalls, wallDropKnobs, wallHoldKnobs, wallHoldLeftMs } from "./wallHold";
import { WORK_QUIET_MS, endHeldWalls, forgetHeldWalls, heldWallsActive, heldWallsOf, holdWallsBeside, standsInHeldWalls, type HeldWalls } from "./wallsBeside";
import { WINDOW_PASSES, WallWindow, endWindow, windowDue, windowRound, type WindowMob } from "./wallWindow";
import { howKnown, knownHostiles, knownOnly, mobKnown, noteSight, soundToTurnTo, unknownHostileIds } from "./mobKnown";
import { boundAs, creakingActive, creakingKnobs, creakingLetBe, creakingToFace, CREAKING, FACE_RANGE, type CreakingSeen } from "./creaking";
import { creakingSightOf, faceCreaking, FACE_CREAKING_MS } from "./faceCreaking";
import { turnToward } from "./frontSight";
import { declaredWait } from "./standstill";
import { useSlowKnobs, usedHand, usingItem } from "./useSlow";
import { gapKnobs, gapTrace, handOverAtOnce, HANDOVER_HIT_MS, HANDOVER_HOLD_MS, HANDOVER_NEAR, HIT_TICK_MS, keepShield, OWN_RULES_KINDS, ownRulesOf, shieldKeptFor, takeKeptShield, threatAtBot } from "./handOver";
import { holdWhileLettingGo, letGoPlan } from "./letGo";
import { DEAD_END_SHIELD_STOP_MS, DIG_NEAR, deadEndHeld, deadEndHeldKnobs, deadEndHeldSeenKnobs, deadEndKind, deadEndShieldStop, deadEndStrikers, flightDigWanted, flightWayKnobs, onwardAfterBack, shooterBarsDeadEnd } from "./flightWay";
import { pathTurn } from "./pathBudget";
import { CAVE_DIG_HITS, CAVE_DIG_HITS_MS, CAVE_MOUTH_CLEAR_MS, CAVE_MOUTH_FIGHTS, CAVE_NOOK_WALK, CAVE_UP_SCORE, caveDigInWanted, caveLockAt, caveLockOf, caveNookPlan, caveStand, caveStandTarget, caveFlightKnobs, awayFromShooters, flightOnGotNowhere, groupFlightUpFrom, groupShootersOf, heldByCaveLock, HELD_WITHIN, offCellMiddle, offNookMiddle, shootersBarTheWayOut, toNookMiddle, type CaveLock, mouthAgainWanted, nookWalkPass, wallsHeldOnly, noWayFightFirst, noWayWatchAgain, NOWAY_AGAIN_MS, STAND_NEAR } from "./caveFlight";
import { WEAK_HOLD_MAX_MS, WEAK_STILL_FOUGHT, boundedByWeakness, hitUnderWeakness, waitOutWeakness, weakAtHand, weakFlees, weakStandWalls, weakWallsAt, weakWordsOf, weaknessOf, withParched } from "./parched";
import { shieldLeftUp, wedgeKnobs } from "./wedge";
import { fightOnNow, markFight, nightBareNow } from "./fightOn";
import { FIRE_CUT_WHY, fireNextNow } from "./fireNext";
import { HELD_FIGHTS, HELD_FIGHT_MS, NOOK_BLOWS_MS, heldCellKnobs, heldFightFoe, noWayWallsKept, type HeldPlace, nookUnderBlows, shooterCellKnobs, shooterOutWith, strikeOutWith, strikeWaits, wallsHereWay } from "./heldCell";
import { HELD_LEGS, fireWords, heldFireOf, heldUpFrom, pickOutOfSight } from "./heldShooter";
import { AWAY_KEEP, type AwayMob, awayBar, awayMobsOf, awayWords, fleeAwayKnobs, insideThem, legToward, trailTowardFrom, wayAheadToward } from "./fleeAway";
import { COVER_AWAY_MS, COVER_AWAY_NODES, COVER_AWAY_RADIUS, COVER_BACK_MIN, backTowardFrom, coverBackKnobs, coverBar, pickAwayCells, towardWords, wallInBody } from "./coverBack";
import { fleeRimKnobs, offTheRimPick, rimCell, rimPursuer } from "./fleeRim";
import { NOWHERE_OUTCOMES, NOWHERE_WORDS, flightGotNowhere, nowhereWhy, tossKnobs } from "./flightNowhere";
/** A reaction that has not ended this long after its abort is ended (5m). */
const REACTION_GRACE_MS = 2000;

/** What the reflexes need from the body. Kept narrow so the two do not depend on each other's internals. */
export interface ReflexHost {
  bot: Bot;
  context(signal: AbortSignal): ActionContext;
  interrupt(reason: string): boolean;
  readonly busy: boolean;
  readonly activity: { fighting: boolean; atDragonHead?: number; portalFight?: boolean; breathSprintUntil?: number };
  addEvent(name: string, detail: string): void;
  msSinceDamage(): number;
}

const TICK_MS = 250;

/** 11o: why boat_top starts (and what it cuts): where the bot is held, and whether the boat is still under it. */
function strandedWhy(bot: Bot): string {
  const p = bot.entity.position;
  const boat = strandedOnBoat(bot)?.boat;
  return `held on a boat's top at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) with no boat call under way (the physics off${boat ? ", the boat under the feet" : ", the boat gone"})`;
}
/** 5s: the spoil is not thrown out again for this long after a throw (what it picks up again meanwhile waits). */
const JUNK_AGAIN_MS = 20000;
/** 8j: a request for room between programs at most this often. */
const ROOM_AGAIN_MS = 60000;
/** A clean_up is not started again for this long after one (5l). */
const TIDY_AGAIN_MS = 15000;
/** Nor a gather (5l). */
const GATHER_AGAIN_MS = 5000;
/** 13f: the fetch of a boat a ride left (boatBack.ts): its time, and the pause after each. */
const BOAT_BACK_MS = 45000;
const BOAT_BACK_AGAIN_MS = 10000;
/** 6a: this many hits by mobs within UNANSWERED_MS with no reaction make the bot answer them itself. */
const UNANSWERED_HITS = 3;
const UNANSWERED_MS = 8000;
/** The event about unanswered hits at most this often. */
const UNANSWERED_AGAIN_MS = 15000;
/** 6a: no meal begun within this long of a mob's hit. */
const MEAL_AFTER_HIT_MS = 3000;
/** 16v (burnMeal.ts): the burn meal not tried again sooner after one began. */
const BURN_FIRST_AGAIN_MS = 3000;
/** 17j (burnMeal.ts lavaBurnKnobs.walls): the walls after the lava not begun again sooner after one began. */
const LAVA_WALLS_AGAIN_MS = 5000;
/** Eat when the hunger bar is at or below this, or when hurt and not full. */
const EAT_AT_FOOD = 14;
const EAT_WHEN_HURT_BELOW_HEALTH = 14;
/**
 * Hurt at all with the bar under this: a meal too (the body heals only from a bar of 18; z1m-s1 fought at 86 min
 * with health 15 and food 15, healing nothing, and died).
 */
const HEALS_FROM_FOOD = 18;
/** An arming that failed (no room for the table, a craft refused) is not tried again for this long. */
const ARM_AGAIN_MS = 30000;
/** 6t: each failure in a row doubles the wait, up to this (z1j: four tries of 16.6 s each at 46 s apart, each one the same stalled craft). */
const ARM_AGAIN_MAX_MS = 240000;

/** 6t: the wait before the next arming after `failures` in a row (pure, for the tests). */
export function armAgainAfter(failures: number): number {
  return failures <= 0 ? 0 : Math.min(ARM_AGAIN_MAX_MS, ARM_AGAIN_MS * 2 ** (failures - 1));
}
/** 6p: the night's arming between programs looks at what is carried at most this often. */
const ARM_LOOK_MS = 5000;
/** A retreat weighs its way back against the hostiles within this distance, those after the bot and those ahead (5i). */
const KNOWN_THREATS = 32;
/** Burning, a shooter's hit counts this long for the low-health reflexes (5x). */
const BURNING_SHOT_MS = 8000;
/** At or below this health a nearby hostile means running, not fighting. */
const FLEE_AT_HEALTH = 8;
/**
 * The wither effect (a wither skeleton's hit) goes on draining health after the fight; a flight
 * at 8 still ended in "withered away" on n2. While it lasts the bot runs earlier.
 */
const FLEE_AT_HEALTH_WITHERING = 12;
/**
 * The flight threshold rises for each of these at most to 12: at 16 (withering with two mobs
 * close) an n3 run broke off a fight with a wither skeleton at health 15 and never finished one.
 */
const MAX_FLEE_AT_HEALTH = 12;
/**
 * Mobs that shoot: running from them does not help, being out of their sight does. Wither
 * skeletons are not among them: they fight with swords, and hiding from one at arm's length killed the bot.
 */
// 17c (parched.ts): the parched too (parchedKnobs.shooter).
const SHOOTERS = withParched(["blaze", "ghast", "skeleton", "stray", "bogged", "pillager"]);
const FLEE_DISTANCE = 16;
/** 9l: the early dig-in's look (a pocket plan over the ground round the bot) at most this often. */
const EARLY_POCKET_EVERY_MS = 1500;
/** The breath reaction's time, from the program's interruption on. */
const BREATH_REACTION_MS = 20000;
/** A hostile this close gets fought even before it lands a hit. */
const DEFEND_RANGE = 3.5;
/** After taking damage, a hostile within this range is taken to be the attacker. */
const ATTACKER_RANGE = 8;
/** The defend reflex's fight (its reaction 25 s); 16i: the fight on after a rearm until 3 s past it. */
const DEFEND_FIGHT_MS = 20000;
/** Never melee these; get away instead. */
// 5j, the user's rule: a piglin brute (it attacks anyone, gold or not) and a vindicator carry axes,
// whose hit disables a shield for 5 s: run from them as from a creeper.
// 7o: a polar bear (30 health, 4 to 9 a blow; bearAnswer.ts answers it first) and an angry iron golem (up to 21) neither.
const ALWAYS_FLEE = new Set(["creeper", "piglin_brute", "vindicator", "polar_bear", "iron_golem"]);
const CREEPER_RANGE = 6;
/** 15i: run from and never fought: ALWAYS_FLEE's, and the mobs no reflex fights (threats.ts neverFought: a warden). */
const alwaysFled = (name: string | undefined): boolean => ALWAYS_FLEE.has(name ?? "") || neverFought(name);
/**
 * 15i (z15i-s11): a warden known this near is run from at once, before the water's rules, a bear's, the creepers', any
 * fight; a reaction that holds the bot in place gives way to it. The flight's own end (none within SAFE_DISTANCE, 14)
 * lies beyond it, so a warden that stays behind starts no flight again.
 */
const WARDEN_RANGE = 12;
const DROWNING_AT_OXYGEN = 6;
/**
 * How long a bubble column over magma may hold the bot under before the surface reflex takes it out. 8h: none, the
 * first tick that finds it so, not a second: it pulls 3 to 5 blocks a second (z2f-s2's column took the bot from y 14
 * to 6 before the reaction had it out; at 200 ms still 4), and no swim of the body's goes into one any more.
 */
const PULLED_DOWN_MS = 0;
/**
 * Without a sword or axe a fight with fists loses against two zombies, and against one it costs
 * most of the health bar. An unarmed bot runs from a hostile this close (or one that hit it).
 */
const UNARMED_FLEE_RANGE = 6;
/**
 * A flight that did not get the bot away from a mob that does not come after it (it went less than
 * STANDOFF_MOVED, the mob still within UNARMED_FLEE_RANGE) is not run again from that mob for
 * STANDOFF_MS, unless it comes STANDOFF_CLOSER nearer, within STANDOFF_CLOSE, or hits. In 5e's n3
 * (R336) the bot respawned 5 blocks from a magma cube that stayed there: the flee went 0 blocks
 * back the way it came, 4 times a second, and every program the model tried was cut within 0.7 s
 * until it gave up.
 */
/** How long a magma floor the reflex found no way off is left to the program. */
const MAGMA_LEFT_MS = 8000;
/** 23a (floatingFloor.ts): standing still this long on a floating falling floor with no walk under way: off it. */
const FLOAT_STILL_MS = 500;
/** 23a: under this horizontal speed (blocks a tick) the body stands. */
const FLOAT_STILL_SPEED = 0.03;
/** 23a: the step off's reaction limit, and the step off before a reaction that stands (floorFirst). */
const FLOAT_REACTION_MS = 6000;
const FLOAT_FIRST_MS = 2500;
/** 23a: after a step off that found no way, none tried again for this long (the reactions go on with the rules lifted). */
const FLOAT_QUIET_MS = 20000;
/** float1 (floatingFloor.ts float1Knobs.cut): a block refused on the floating floor this long ago or less: off it at once. */
const FLOAT_ASKED_MS = 3000;
/**
 * 23a (the band drill, floatFloor23a.itest.ts: flee_group walled the bot in on the band, which fell): a flight begun on a
 * floating floor steps off it first, never toward a known hostile within FLOAT_THREAT_RANGE, for FLOAT_FLIGHT_MS at most, unless
 * one is within FLOAT_AT_HAND (then at once, the lesser harm; a reaction that stands too: no step off under a mob's blows).
 */
const FLOAT_FLIGHT_MS = 2000;
const FLOAT_AT_HAND = 3;
const FLOAT_THREAT_RANGE = 16;
/**
 * 23a2 (floatingStep.ts atHandWayOff, atHandStepKnobs.on; docs/phases/23a2.md): a reaction that stands, begun on a floating floor
 * over lava or a drop the health does not outlive with a known hostile within FLOAT_AT_HAND, steps off it first away from the
 * known hostiles for this long at most (a walk under a mob's blows: shorter than a flight's).
 */
const FLOAT_AT_HAND_MS = 1500;
/** 16n (hurtingBlock.ts): the way out of a hurting block's limit (up to 8 cells of powder snow by hand, 0.4 s each and the look). */
const HURTING_REACTION_MS = 8000;
/** 16n: after a way out that left the body in or at the block, that block left to the program this long. */
const HURTING_LEFT_MS = 5000;
const STANDOFF_MOVED = 2;
const STANDOFF_MS = 20000;
const STANDOFF_CLOSER = 1;
const STANDOFF_CLOSE = 3;
/**
 * A solid block this close above the head means the bot is underground (or indoors). There a
 * flight away from the mobs runs into passages nobody has seen and, in a cave system, into the
 * next group of mobs; the way the bot came is the one stretch known to be walkable and to lead
 * somewhere it survived.
 */
const ROOF_SEARCH = 24;
/** How far back the trail reaches: one point per block walked. */
const TRAIL_POINTS = 240;
const TRAIL_MAX_AGE_MS = 120000;
/** One leg of a retreat along the trail (10m: its points back from the end, retreat's `along`). */
const RETREAT_LEG = 10;
/** Farther than the bot can move between two ticks, even falling. */
const TRAIL_JUMP = 8;

interface TrailPoint {
  x: number;
  y: number;
  z: number;
  t: number;
  /** The head was out of water there: a place to breathe. */
  air: boolean;
}

/** Out of melee reach for good: a ghast floats far above and shoots from up to 60 blocks. Without a bow it is not fought. */
const NO_MELEE = new Set(["ghast"]);
/** 13o: after a shot at a ghast (killed or not) no other before this: the program's walk goes on between. */
const GHAST_BOW_QUIET_MS = 3000;
/**
 * A hostile that hit the bot from this far (a skeleton's arrow) is the one fought back, not
 * whatever stands nearest; the server names the shooter with every hit.
 */
const RANGED_ATTACKER_RANGE = 16;
/**
 * Shooters that hover are not gone after: on n2 a chase after a blaze 15 blocks off ended
 * "still alive after 20 s" with the bot standing below it, burning, 14 damage down, and fights
 * with blazes hovering 5 to 6 blocks away ended "out of reach" the same way, again and again. A
 * blaze is fought once it is within reach (3.5 blocks); hit from further off the bot takes cover,
 * and a blaze that follows it round the corner comes close enough.
 */
const NOT_CHASED = new Set(["blaze", "ghast", "ender_dragon"]);
/**
 * Not shot back at or hidden from when it hits from afar: the dragon. It flies off after every
 * charge, no cover holds against its breath, and in the End the program decides when to fight it.
 */
const LEFT_TO_THE_PROGRAM = new Set(["ender_dragon"]);
const BURNING_BLOCKS = new Set(["fire", "soul_fire"]);
/** Arrows the bot shoots back at a blaze or ghast in one go: a blaze takes three or four, a ghast two. */
const SHOOT_BACK_ARROWS = 6;
/** A melee mob this close at low health is run from, even with a shooter in sight. */
const MELEE_CLOSE = 4;
/**
 * Reflexes that fight; at low health they are broken off for the flight. On n3 a shoot_back went
 * on at health 1 while the bot burned, and a fight with a blaze that moved out of line waited 6 s.
 */
// 11d: off_the_rim's shield fight from its stand (rimCharge.ts) too.
// endbow2: spiders, the spider watcher's fight (spiders.ts), as endermen.
const FIGHTS = new Set(["defend", "shoot_back", "fight_cubes", "answer_hit", "endermen", "spiders", "off_the_rim", "shoot_ghast"]);
/** 22e part two (fightOn.ts markFight): the melee reactions that make a fight under way. */
const MELEE_FIGHTS = new Set(["defend", "fight_close", "answer_hit"]);

/** Reflexes that deal with the bot's own body; one of the others gives way to them. */
/**
 * At the sitting dragon's head with this much health or more, the attack keeps hitting this long in
 * its breath before the breath reflex takes the bot out (4k). In 4k's first g2 round the breath
 * reflex cut five of the seven sittings in which the sword reached the head, after 1 to 12 s (12 to
 * 25 done in them; the one sitting it did not cut gave 51 in 8 s, until the dragon took off); a
 * second at the head is about 9 to the dragon (a hit of 6 every 0.65 s), a second in the breath
 * about 4 to the bot.
 */
const HEAD_GRACE_HEALTH = 14;
const HEAD_GRACE_MS = 2500;
/** After a grace, none again for this long (a sitting lasts up to about 55 s; the next breath there is the reflex's). */
const HEAD_GRACE_AGAIN_MS = 15000;

// 11r: charge_hole (dragonCharge.ts), the hole against the dragon's charge; leave_height, off a tower or pillar at low health.
/** 26a: a face_creaking that found no way back is not begun again for this long (but on a blow). */
const CREAKING_AGAIN_MS = 10000;
// flow1 (lavaComing.ts): step_from_lava, the step back from lava running toward the body.
const LIFE_SAVING = new Set(["surface", "escape_lava", "out_of_fire", "off_magma", "out_of_breath", "out_of_dragon_reach", "free_head", "dodge_fireball", "out_of_portal", "boat_top", "charge_hole", "leave_height", "off_hurting_block", "step_from_lava"]);
/** flow1: after a step back that found no stand, none again for this long (the lava's own reflex once it is in). */
const COMING_QUIET_MS = 1500;
/** flow1: the step's limit (its walk 3 s at most). */
const STEP_FROM_LAVA_MS = 5000;
/** 11o: the boat_top reaction's limit (breakBoat: up to 12 hits at full charge, 0.65 s apart with a sword, 0.9 with a pickaxe). */
const BOAT_TOP_MS = 12000;
/** 11r: the life-saving reactions the charge's hole cuts: in the hole the bot is under a cloud's flat box, and a fireball's burst hurts where the throw kills. */
const CHARGE_CUTS: ReadonlySet<string> = new Set(["out_of_breath", "dodge_fireball"]);
/** 11r: whether charge_hole takes the bot from the reaction under way (none, a chore or fight, the breath's walk, a dodge). */
export function chargeTakesOver(current: string | null): boolean {
  return current !== "charge_hole" && current !== "leave_height" && !(current !== null && LIFE_SAVING.has(current) && !CHARGE_CUTS.has(current));
}

/**
 * Survival without the LLM: runs every quarter second, whether or not a program is running.
 * Eating slips in between actions. Anything urgent (attacked, low health, lava, drowning)
 * interrupts the running program, deals with the danger, and leaves a "reflex" event that
 * tells the agent what happened.
 */
export class Reflexes {
  private timer: NodeJS.Timeout | null = null;
  private acting = false;
  /** Set while a reflex has taken over the bot (fighting, fleeing, escaping), not while it merely eats. */
  private takeover: Promise<void> | null = null;
  /** The reflex that has the bot now, so that a more urgent one can stop it. */
  /** 15f2: `focus`, the owner's focus tactic at its first wither skeleton: the low-health cut held off until its death. */
  private current: { name: string; controller: AbortController; focus?: boolean; heldWalls?: boolean } | null = null;
  /** old3b (bruteWalls.ts): the next reaction's flight holds its no-way end's walls past its limit (read and cleared by react). */
  private heldWallsNext = false;
  /** 9m: the watch of the reaction under way for standing while a mob strikes it (hurtStanding.ts). */
  private stand: StandWatch | null = null;
  /** 9m: the last reaction the watch cut, for the tick's next answer (the fight at hand with a weapon). 9u: `since`, its watch's window start (one chain, one start). */
  private stoodCut: { at: number; why: string; name: string; since: number } | null = null;
  /**
   * 9u: set by the tick's answer to a cut when it flees (hurtStanding.ts afterCut): the reaction this tick starts is the flight after the cut.
   * 10m2: `group`, the group read answered it (cutShooterKnobs.known: a shooter known by sight or by its arrow counted): the tick's own group read reads so too.
   */
  private cutFlightNext: { words: string; group?: boolean } | null = null;
  /** 9u: the flight after the last cut: its watch (and the window start its chain keeps), where and when it began. */
  private cutFlight: { since: number; watch: StandWatch; name: string; from: Vec3; at: number } | null = null;
  /** 9m: the window of a watched reaction that ended uncut, for one that begins within STAND_CHAIN_MS; the mobs' hits since. */
  private standCarry: { at: number; carry: StandCarry; hits: number[] } | null = null;
  /** 12r (kinStand.ts): the blows of the walking melee kin, when (the last few), for the flights' reading. */
  private kinBlows: number[] = [];
  /** 12r (kinStand.ts): when the last flight from the kin failed (a blow of theirs in it, one of them close at its end); null: the last one did not. */
  private kinFlightFailedAt: number | null = null;
  /** 21b (healFirst.ts): no heal_up before this (HEAL_QUIET_MS after one that did not heal). */
  private healQuietUntil = 0;
  /** 21b (healFirst.ts K2, K3): no pillar of theirs before this (after one that did not get up, or held on top with them still below). */
  private lowPillarQuietUntil = 0;
  private quietUntil = 0;
  /** gap1 (handOver.ts): a reaction's end handed over with the threat at the bot, when; 0 once the next reaction begins. */
  private handOverAt = 0;
  /** gap1: the last hand-over at once (handOverAtOnce). */
  private lastHandOver = 0;
  /** gap1: the tick asked after a mob's hit with no reaction under way, pending. */
  private hitTickPending = false;
  /** After an arming that failed, the flight again until then (5i). */
  private armAgainAt = 0;
  /** 6t: armings that failed in a row (armAgainAfter); none after one that made the sword. */
  private armFailures = 0;
  /** 6t: no dig-in before this (respawnNight.ts), after one that found no ground or failed. */
  private digInQuietUntil = 0;
  /** 13q's review: what held the tick's roof_up back last (digits as #) and when it was said (a walls note). */
  private roofHeld = { why: "", at: 0 };
  /** 13q: the next roof_up not before this. */
  private roofUpAt = 0;
  /** 10u: no nook looked for again before this (none to be had where the bot stood). */
  private nookQuietUntil = 0;
  /**
   * 12l: the encounter with angry endermen (endermanGroup.ts): when one was last known within ENDERMAN_GROUP_NEAR, and whether
   * a nook failed in it (the owner's word: not started again in the same encounter); forgotten ENCOUNTER_QUIET_MS after.
   */
  private enderEncounter = { lastAngry: 0, failed: false };
  /** 12l: the group's answer of the last 50 ms (asked by the tick's cut, the reactions and the group read). */
  private enderAnswerCache: { at: number; sealed: boolean; value: { answer: EndermanGroupAnswer; why: string; plan: NookPlan | null; target: number } | null } | null = null;
  /** 9l: the early dig-in looked for again not before this (its pocket plan reads the ground). */
  private earlyPocketAt = 0;
  /** 7j: a low dig-in at night under way (respawnNight.ts judgeLowDigIn): the group's read does not cut it. */
  private lowDigIn = false;
  /** 8v: a flight from walking shooters under way (runFromShooters): the low dig-in cuts it where it applies. */
  private shooterFlight = false;
  /** 8v: the critical walls from skeletons under way, with 7r's hold in them (holdingLow: the next program waits). */
  private lowWalls = false;
  /** gap1 (gapKnobs.lowWalls): 8v's own walls from skeletons under way (not 17d's or 21b's, which set lowWalls too). */
  private shooterWalls = false;
  /** 17d: no walls for a night too hurt for it (lowNightNow) before this, after a set that did not close round the bot. */
  private lowNightQuietUntil = 0;
  /** 10e: a break-off's walls among many blazes under way (wallsThroughFireOff, wallFire.ts): a fire at the feet does not cut them. */
  private wallsThroughFire = false;
  /** 9z: the skeletons the cycle found out of reach on foot (shooterFight.ts OutOfReach), kept while the bot stays out of their reach. */
  private reachBook: OutOfReach | null = null;
  private get outOfReach(): OutOfReach {
    return (this.reachBook ??= new OutOfReach(this.host.bot));
  }
  /** 8c: the quiet chore under way was cut for danger (choreCut): no quiet half second after it, the flight or the fight at once. */
  private choreCutNow = false;
  /** chk3c (cagePhase.ts fireIsTheCages): since when the bot's cells hold fire (0: none at the last tick). */
  private fireSince = 0;
  /** 20e3 (pickaxeFight.ts): the pickaxe's stand under way (pickaxeStand): not cut for a spawner while one is at hand. */
  private pickStanding = false;
  /** 16f (deepDark.ts): no leave of the shriekers' reach before this (after one that found no way out), no quiet way from a warden before this. */
  private leaveAgain = 0;
  private quietAgain = 0;
  /** 16k (wardenFlight.ts): no flight from a warden's boom (15i's from 12 as ever) before this, after one that found no way out of it. */
  private wardenAgain = 0;
  /** 26a: a face_creaking that found no way back (or ran out of time) is not begun again before this, but on a blow. */
  private creakingAgain = 0;
  /** 6p: the night's arming looks again from then. */
  private armLookAt = 0;
  /** A shield being put in the off hand (5j), so the tick does not start it twice. */
  private equippingShield = false;
  /** After an escape from a magma floor that found no way off, until when the magma is left to the program. */
  private magmaQuietUntil = 0;
  /** 25b (magmaFight.ts magmaFightHold): the wait for a fight at hand on the magma to begin. */
  private magmaFightWait: FightWait = { since: 0, seen: 0 };
  /** 23a (floatingFloor.ts): no step off a floating floor before this (one found no way); the still watch's start and last look. */
  private floatQuietUntil = 0;
  private floatSince: number | null = null;
  private floatSeen = 0;
  /** 16n: after a way out of a hurting block that left the body in or at it, until when that block is left to the program. */
  private hurtingQuiet: { block: string; until: number } | null = null;
  /** 16n: the tick's hurting block to get out of (none while its quiet runs), for the meal's cut. */
  private hurtingNow: { block: string; why: string } | null = null;
  /** flow1: after a step back from lava that found no stand, until when none is tried again. */
  private comingQuietUntil = 0;
  /** lip1 (runLip.ts): since when a run of water carries the body toward lava with no key held (and the tick that last read so). */
  private runHeld: { since: number; last: number } | null = null;
  /** lip1: after a leave_run that did not get out of the run (or a look that found no way out), until when none is tried again. */
  private runQuietUntil = 0;
  /** lip1: when the model was last told that there is no way out of the run. */
  private runNoWaySaidAt = 0;
  /** 6a: in the portal the bot arrived through, not out of it since (it takes no player back before). */
  private portalArrival: { at: number; seenIn: boolean } | null = null;
  /** Where the bot walked recently, oldest first: the way back for a retreat underground. */
  private trail: TrailPoint[] = [];
  /** 10m: the zombies near the bot, for the wave read (zombieWave.ts). */
  private readonly waves = new WaveBook();
  private trailDimension = "";
  /** While a program's own walk is taking the bot out of a breath cloud: until when it is let walk, and from where. */
  private breathGrace: { until: number; from: Vec3Like } | null = null;
  /** Until when the attack at the sitting dragon's head is let hit on in its breath. */
  private headGrace: number | null = null;
  /** No new grace before this: one grace a sitting, however the cloud comes and goes at the feet. */
  private headGraceAgain = 0;
  /** Mobs an unarmed flight did not get away from and that stay where they are, by entity id (STANDOFF_MS). */
  private readonly standoff = new Map<number, { until: number; distance: number }>();
  /** 12m: the turn toward a hostile heard and not seen under way (mobKnown.ts soundToTurnTo), and the last sound turned to. */
  private soundTurn: { controller: AbortController; id: number; name: string; at: number } | null = null;
  private soundTurnedTo = 0;

  /** Ends the watch for a broken shield (5r). */
  private stopShieldWatch: (() => void) | null = null;
  /** 16i: the main hand's break watch (rearm.ts watchWeaponBreak). */
  private stopWeaponWatch: (() => void) | null = null;

  /** The fall reflex: on the physics tick, not this one's quarter second. */
  readonly fall: FallBreaker;

  constructor(private readonly host: ReflexHost) {
    this.fall = new FallBreaker(host, { preempt: (reason) => this.current?.controller.abort(`falling: ${reason}`) });
    // 18j (blazeRest.ts): the way the bot came, for the rest's cover from a blaze's fire.
    restTrails.set(host.bot, () => this.trail.slice());
  }

  /**
   * 9m: a deliberate stand at this moment inside the reaction under way (hurtStanding.ts): the hand in use (a raised
   * shield, a meal, a drawn bow), the walls, a pillar or the fight at hand of a flight (standingOnPurpose), a fight's
   * hold of the hand (activity.fighting), walls round the bot or a hole with a block over it. Null: none.
   */
  private deliberateNow(): string | null {
    const { bot } = this.host;
    if (!bot.entity) return "no body";
    if (bot.usingHeldItem) return "the hand in use";
    const purpose = standPurpose(bot);
    if (purpose) return purpose;
    if (this.host.activity.fighting) return "a fight";
    if (sealedAround(bot) || sealedIn(bot)) return "walled in";
    return null;
  }

  /** The reaction steering the bot now, if any (for the hurt trace and the tests). */
  get reacting(): string | null {
    return this.current?.name ?? null;
  }

  get running(): boolean {
    return this.timer !== null;
  }

  /**
   * wall3 (wallsBeside.ts): the hold in the bot's walls beside the reflexes, read below the reflexes' answers. Over (the bot out of
   * its cell, the walls open, its time over, nobody near): said so, the chores let go, an open window shut. Under way: its own work
   * when a piece is due (wallsWorkDue), one piece a reaction (`walls_hold`); else nothing, the tick goes on.
   */
  private wallsBesideNow(): Promise<void> | null {
    const { bot } = this.host;
    const h = heldWallsOf(bot);
    if (!h || !bot.entity) return null;
    if (!h.holding) {
      // Over: kept while the bot stands in its cell (the walls count shut there: sealedAround, 11m's guard), forgotten once out.
      const p = bot.entity.position;
      if (Math.floor(p.x) !== h.cell.x || Math.floor(p.y) !== h.cell.y || Math.floor(p.z) !== h.cell.z) {
        forgetHeldWalls(bot);
        setWallDrops(bot, null);
      }
      return null;
    }
    if (!heldWallsActive(bot, solidOf(bot))) {
      const words = heldWallsEndWords(bot, h);
      endHeldWalls(bot, words);
      wallsSaid(bot)(words);
      this.host.addEvent("walls_hold", words);
      if (h.window.open) return this.takeOver("walls_hold", "the hold in its walls over: its window shut", 6000, async (ctx) => {
        await endWindow(ctx, h.window);
        return h.window.open ? "the window left open" : "the window shut";
      });
      if (h.window.opened > 0) bot.setControlState("sneak", false);
      return null;
    }
    if (Date.now() < h.quietUntil) return null;
    const due = wallsWorkDue(bot, h);
    if (!due) return null;
    return this.takeOver("walls_hold", due.why, due.limitMs, async (ctx) => {
      const did = await doWallsWork(ctx, h, due.work);
      if (!did.done) h.quietUntil = Date.now() + WORK_QUIET_MS;
      return did.text;
    });
  }

  /**
   * A hold in walls with mobs that strike standing round them (5x): the flight's walls where there was
   * no way out, or a break-off's. The settle limit does not cut it for the next program (5r's open item:
   * in the sealed drill the next program walked out among the group).
   */
  holdingWalls(): boolean {
    const name = this.current?.name;
    const { bot } = this.host;
    // wall3 (wallsBeside.ts): the hold in its walls beside the reflexes under way: a reaction in it is not stopped for the program.
    if (bot.entity && heldWallsActive(bot, solidOf(bot))) return true;
    // 11m: the flight's hold in its walls under way (wallHold.ts), to its own end: its window shut, its words (the second A/B's
    // first fix rep: the hold's last kill left no mob within 6, the next program cut the reaction while it shut the window).
    if (name === "flee_group" && wallHoldLeftMs(bot) > 0) return true;
    // old3b (bruteWalls.ts): so too the brute's flight's hold in its walls.
    if (name === "flee" && this.current?.heldWalls && wallHoldLeftMs(bot) > 0) return true;
    // 6t: the bare respawn's hole, sealed (respawnNight.ts): held its while, not walked out of by the next program.
    if (name === "dig_in" && bot.entity && sealedIn(bot)) return true;
    // 7q: the way below at night under way (nightBelow.ts): its shaft and roof not cut by the next program.
    if (name === "go_below") return true;
    // 14n (tridentSight.ts): the same way below taken from a flight's rest, under the flight's name.
    if (name === "flee" && tridentBelowUnderWay(bot)) return true;
    // 10u: the nook against an enderman group (endermanGroup.ts) to its own end: its hold ends 4 s after the last angry one
    // known near, at most 45 s, then the pearls and the way up its shaft. The A/B's nook reps were all stopped by the next
    // program's settle limit (20 s) after their kills, the pearls and the climb left undone.
    if (name === "nook") return true;
    // 11h (the version workaround, dragonSight.ts): the bot shown to the landing dragon until its first look, not stopped by
    // the next program's settle limit (the server test: stopped after 20 s, the program started and was cut again at once).
    if (name === "show_to_dragon") return true;
    // The flight's walls going up or held where there was no way out (5x: the drill's walls with a cell
    // left open, cut by the settle limit as the next program came), or walls all round.
    if ((name !== "flee_group" && name !== "break_off") || !bot.entity || !(sealedAround(bot) || (name === "flee_group" && wallsUp.has(bot)))) return false;
    return nearbyEntities(bot, { kind: "hostile", maxDistance: 6 }).some((e) => shieldKind((bot.entities[e.id] ?? e) as never) !== "plain" || heavy(e.name, cubeSize(bot.entities[e.id])));
  }

  /**
   * 7r: the low dig-in's hold under way (respawnNight.ts holdLow): the next program waits for its end (body.ts settled).
   * 21b (healFirst.ts, docs/phases/21b.md): K1's and K2's roofed walls and their low hold (lowWallsHeld, climb_away's too), and K1's
   * hold in the open (heal_up, HEAL_HOLD_MS at most): the server test's first fix arms were stopped at the settle limit's 20 s
   * ("it held up the next program"), and the program walked on at 3.3.
   * 25a (pillarUp.ts pillarHealHolds, pillarHealKnobs.hold; docs/phases/25a.md): a reaction's pillar hold on top under way with the
   * health under K1's `upTo` (z25d: 14u's pillar from three wither skeletons, healed 4 to 12.5 on top, cut by the program's goTo at
   * the settle limit, its top dug, dead 17 s later).
   */
  holdingLow(): boolean {
    const name = this.current?.name;
    const { bot } = this.host;
    if (name !== undefined && bot.entity && pillarHealHolds({ onTop: onPillarTop(bot), health: bot.health, upTo: healFirstKnobs.upTo })) return true;
    return (name === "dig_in" && this.lowDigIn) || ((name === "break_off" || name === "climb_away") && this.lowWalls) || name === "heal_up";
  }

  /** Resolves once no reflex is steering the bot; a program started earlier would fight it for the controls. */
  async settled(): Promise<void> {
    for (;;) {
      while (this.takeover || this.fall.active) await (this.takeover ?? this.fall.settled());
      // 10z: in the lava with no reaction yet (the one that ran was cut "in lava"): escape_lava is the next, not a program.
      // gap1: a reaction that ended with the threat at the bot: the next reaction first while the threat holds (handOverNext);
      // a shield the defend left up for it lowered for the program when none began.
      if (!this.lavaNext() && !this.handOverNext()) {
        if (shieldKeptFor(this.host.bot) && !this.takeover) this.dropKeptShield();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  /** 10z: a mob that strikes at hand (no enderman about) whose blow's push carries the bot over a deadly edge (fightEdge.ts blowsCarryOver). */
  private blowAtRim(): boolean {
    const { bot } = this.host;
    const mobs = mobsAtHand(bot, PUSH_MOBS_WITHIN);
    if (mobs.length === 0 || mobs.some((e) => e.name === "enderman")) return false;
    // 11d: each by its kind's push (a hoglin's longer).
    return blowsCarryOver((p) => bot.blockAt(p), bot.entity.position, mobs.map((e) => ({ ...e.position, name: e.name })), bot.health).length > 0;
  }

  /**
   * 10z (z10q-s8 at 115.17 min): the bot in the lava, alive, the reflexes on and no reaction or fall break under way: the
   * tick's escape_lava is next. Before, a reaction cut "in lava" (defend, its blow's push off the ledge) let the next program
   * start the same moment (the model's mc.findFortress, queued during the fight, 4 ms on), and escape_lava then waited for
   * that program to let go (3.3 s: its model call ignored the abort) while the bot burned from 15.7 to 2.
   */
  lavaNext(): boolean {
    const { bot } = this.host;
    return this.timer !== null && !this.takeover && !this.fall.active && !!bot.entity && bot.health > 0 && inLava(bot);
  }

  /**
   * gap1 (handOver.ts; tobycm1 runs 42, 11-r3, 24, 19): a reaction ended with the threat at the bot, the threat holds and no
   * reaction has begun since (the tick asked at once, then at its pace): the next program waits (settled), HANDOVER_HOLD_MS at
   * most. Before, the program queued during the reaction started the same millisecond (42: mc.wait(20000) with the shield down,
   * piglins at 1.6, two hits in it before flee_group), and the next reaction waited for it to let go.
   */
  handOverNext(): boolean {
    const { bot } = this.host;
    return this.handOverAt > 0 && Date.now() - this.handOverAt < HANDOVER_HOLD_MS && this.timer !== null && !this.takeover && !this.fall.active && !!bot.entity && bot.health > 0 && this.threatNow() !== null;
  }

  /**
   * gap1 (handOver.ts threatAtBot): the threat still at the bot, in words, or null: a known hostile that strikes within
   * HANDOVER_NEAR (mobsAtHand: no shooter, creeper or dragon), a mob's
   * hit within HANDOVER_HIT_MS, or the flight's health (fleeAt) with a known hostile within ATTACKER_RANGE (not the dragon: the
   * program's; not a blaze, OWN_RULES_KINDS). None while the body is held by rules of its own (ownRulesNow).
   */
  private threatNow(): string | null {
    const { bot } = this.host;
    if (!bot.entity || bot.health <= 0 || this.ownRulesNow() !== null) return null;
    const now = Date.now();
    const left = (name: string): boolean => LEFT_TO_THE_PROGRAM.has(name) || OWN_RULES_KINDS.has(name);
    const atHand = knownOnly(bot, mobsAtHand(bot, HANDOVER_NEAR)).map((e) => e.name).filter((name) => !left(name));
    const hit = recentHits(bot, HANDOVER_HIT_MS, now).filter((h) => isMob(bot, h.id) && !left(h.name)).pop();
    const near = atHand.length > 0 || hit ? [] : knownHostiles(bot, ATTACKER_RANGE).filter((e) => !left(e.name));
    const lowNear = near.length > 0 && bot.health <= fleeAt(bot, near) ? near[0].name : null;
    return threatAtBot({ atHand, sinceHit: hit ? now - hit.t : null, hitBy: hit?.name, lowNear });
  }

  /**
   * gap1 (handOver.ts ownRulesOf; the owner's limit of 2026-12-13): the rules of its own that hold the body now, or null: the
   * blaze cage's phase, walls round the bot (as the tick reads them), a fight of a skill's own. No part of gap1 acts then.
   */
  private ownRulesNow(): string | null {
    const { bot } = this.host;
    const walled = !!bot.entity && (sealedIn(bot) || sealedAround(bot) || (wallDropKnobs.on && heldWallsActive(bot, solidOf(bot))));
    return ownRulesOf({ cage: cagePhase(bot) !== null, walled, fighting: this.host.activity.fighting });
  }

  /** gap1 (gapKnobs.lowWalls; tobycm1 run 17): 8v's walls from skeletons under way are not cut by the group read (said with GAP1_TRACE=1). */
  private shooterWallsKept(): boolean {
    const kept = gapKnobs.lowWalls && this.current?.name === "break_off" && this.shooterWalls;
    if (kept) gapTrace("8v's walls not cut for the group");
    return kept;
  }

  /** gap1 (gapKnobs.quietYields): the threat at the bot gives the quiet up (said with GAP1_TRACE=1). */
  private quietYieldsNow(): boolean {
    const threat = this.threatNow();
    if (threat) gapTrace(`quiet given up: ${threat}`);
    return threat !== null;
  }

  /**
   * gap1 (gapKnobs.keepShield): the shield a defend's fight left up (keepShield) lowered unless a defend is under way to take it
   * or the hand-over's hold still waits for one: the program, a meal or no reaction at all gets the hand free (a use under way
   * holds any other use back).
   */
  private dropKeptShield(): void {
    const { bot } = this.host;
    if (!shieldKeptFor(bot) || this.current?.name === "defend" || this.handOverNext()) return;
    takeKeptShield(bot);
    if (usingItem(bot) && usedHand(bot) === "off") bot.deactivateItem();
  }

  /**
   * gap1: whether the reaction `name` begun at `target` takes the shield a defend left up: a defend whose fight is the shield's
   * melee one (shield.ts fightWithShield's melee kinds), not an enderman's, a drowned's or a silverfish's (fights of their own).
   */
  private keptShieldTaken(name: string, target: number | undefined): boolean {
    const { bot } = this.host;
    const foe = target === undefined ? undefined : bot.entities[target];
    if (name !== "defend" || !foe || !bot.entity || isDead(bot, foe) || ["enderman", "drowned", "silverfish"].includes(foe.name ?? "")) return false;
    return shieldFightFor(bot, foe) && (shieldKind(foe as never) === "melee" || shieldedPlain(foe as never));
  }

  start(): void {
    if (this.timer) return;
    // Where the bot walked before the reflexes ran is not known to be a way back from here.
    this.trail = [];
    this.waves.forget();
    // 6a: the world the bot is in now is no arrival (a test's reflexes started after a trip of its own).
    this.trailDimension = String(this.host.bot.game?.dimension ?? "");
    this.portalArrival = null;
    // old3 (docs/phases/old3.md): the flights' quiet after a "no way out" (10 s, set as such a flight ends) is its place's: a start
    // after a stop (a test's next case, elsewhere) does not hold the next group's flight back (meleeRule's open corridor in F1:
    // started 10 s after the closed one's walls, the defend first, the group's flight only after two fights).
    this.fleeQuietUntil = 0;
    // lip1: so are leave_run's quiet after a try and its "no way out" said once a minute (a run's, at its place).
    this.runHeld = null;
    this.runQuietUntil = 0;
    this.runNoWaySaidAt = 0;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    // 12r: the mobs' own blows on the bot noted from the start (chaseStriker.ts: the striker a reaction answers, off_the_rim's).
    if (this.host.bot._client) watchBlows(this.host.bot);
    // rloop1 (reactionLock.ts): the hurts, the blows on the shield and the blows dealt counted from the start; a start begins anew.
    watchLockSigns(this.host.bot);
    this.locks.reset();
    // 19d3 (rimFence.ts watchSwings): the hoglins' swings noted from the start, for the window of a step with the shield down.
    if (this.host.bot._client) watchSwings(this.host.bot);
    this.fall.start();
    this.host.bot.on("death", this.onDeath);
    // pvp1 (playerFoe.ts): a real player's hit struck back as it comes, before its push carries the bot out of reach.
    (this.host.bot as unknown as { on(event: string, listener: () => void): void }).on(PLAYER_HIT_EVENT, this.onPlayerHit);
    // Not on a test's fake bot without a client.
    (this.host.bot._client as typeof this.host.bot._client | undefined)?.on("damage_event", this.onDamageEvent);
    // 7i: the drowning and in-wall hurts for the air watchdog (airHurts.ts).
    if (this.host.bot._client) watchAirHurts(this.host.bot);
    // 22e (difficulty.ts): the server's difficulty from its next packet on, for a bot not made by connectBot or the arena.
    watchDifficulty(this.host.bot);
    // 12b: a ghast's bursts at the bot and the fire hurts (ghastPin.ts: the hit back by count, the meal while burning).
    if (this.host.bot._client) watchGhastFire(this.host.bot);
    // flow1 (lavaComing.ts): the lava that appears near the bot, and its own bucket's work.
    watchLavaComing(this.host.bot);
    // lavaedge1 (lavaHurts.ts): the lava hurts the server deals, for the watch of those nothing answers.
    watchLavaHurts(this.host.bot);
    // 16v (burnMeal.ts): the last touches of lava and fire, for the fire's hurt to come.
    if (this.host.bot._client) watchFireTouches(this.host.bot);
    // 17i2: the hand's charge, for the swat's weapon (smallCubes.ts swatWeapon).
    watchHand(this.host.bot);
    this.host.bot.on("entitySpawn", this.onSpawn);
    trackProjectiles(this.host.bot);
    // 20c (farBlaze.ts): each small fireball's shooter from its spawn, for the blazes that shoot at the bot.
    watchBlazeShots(this.host.bot);
    // 20c4 (shotSight.ts): the projectiles seen and the shots heard (arrows, tridents, the ghasts' and the dragon's fireballs).
    watchShots(this.host.bot);
    watchHealthLoss(this.host.bot);
    // 5r: the next shield on at once when the one in the off hand breaks.
    this.stopShieldWatch = watchShieldBreak(this.host.bot, (text) => this.host.addEvent("shield", text));
    // 16i: a weapon broken in the hand noted; in a fight the next best into the hand at once (rearm.ts).
    this.stopWeaponWatch = watchWeaponBreak(this.host.bot, (text) => this.host.addEvent("weapon", text));
    this.host.bot.on("entityMoved", this.onProjectileMoved);
    // 20c3 (farBlaze.ts shotHeard): a blaze's shot heard is answered as its sound arrives.
    this.host.bot.on("blaze_shot_heard" as never, this.onShotHeard as never);
    // 20c4 (shotSight.ts): an arrow's, a ghast's or the dragon's shot heard, the same.
    this.host.bot.on("shot_heard" as never, this.onShotHeard as never);
    // 20c5 (shotSight.ts shotSightKnobs.lookPause): the fireball of a shot heard that holds a look round seen: the tick at once.
    this.host.bot.on("big_shot_seen" as never, this.onBigShotSeen as never);
    this.host.bot.on("physicsTick", this.holdSneakOnMagma);
    // 6j: a creeper that begins to fuse is looked at as its metadata comes, not at the next tick (creeper.ts).
    watchCreepers(this.host.bot, () => {
      if (this.timer) void this.tick();
    });
  }

  /**
   * On a magma floor with no way off (a pit): sneaking, as a player does, for a sneaking player takes
   * no harm from magma; held while the bot stands on magma, let go once it stands on something else
   * (5j, n3 in the control's world: a respawn, a goTo down into a magma pit with no blocks and no
   * pickaxe, and three deaths there in 50 s, "discovered the floor was lava").
   */
  private sneakOnMagma = false;
  private readonly holdSneakOnMagma = (): void => {
    if (!this.sneakOnMagma) return;
    const { bot } = this.host;
    if (!bot.entity?.onGround) return;
    if (standsOnMagma(bot)) {
      if (!bot.getControlState("sneak")) bot.setControlState("sneak", true);
    } else {
      this.sneakOnMagma = false;
      bot.setControlState("sneak", false);
    }
  };

  /** 25b (magmaFight.ts fightAtHand): a fight at hand on the magma floor (a blow within STRUCK_MS, a medium or big cube near), or null. */
  private magmaFightNow(): string | null {
    const { bot } = this.host;
    if (!bot.entity) return null;
    const now = Date.now();
    const cubesSought = stepWantsCubes(bot);
    // What the sword can hit (the tick's `hittable`): in reach, or in sight for one the defend goes after.
    const hittable = (e: EntityInfo): boolean => {
      const entity = bot.entities[e.id];
      return !!entity && (entityInReach(bot, entity).ok || (!NOT_CHASED.has(e.name) && entityInSight(bot, entity)));
    };
    const known = knownHostiles(bot, ATTACKER_RANGE).filter((e) => this.mayReact(e.id) && !cubeLetBe(bot.entities[e.id], cubesSought) && hittable(e));
    const hitBy = lastAttacker(bot);
    const by = hitBy && now - hitBy.t < STRUCK_MS ? known.find((e) => e.id === hitBy.id && !NO_MELEE.has(e.name) && !alwaysFled(e.name) && !NOT_CHASED.has(e.name)) : undefined;
    return fightAtHand({
      armed: chooseWeapon(bot) !== null,
      fighting: this.host.activity.fighting,
      sealed: sealedAround(bot),
      // The review's red (magmaWalls12y rep 6): heal before fight, at the mark the fights read (the low-health flight, the cut of FIGHTS).
      low: bot.health <= fleeAt(bot),
      struck: by && hitBy ? { name: by.name, distance: by.distance, msAgo: now - hitBy.t } : null,
      cubes: known.filter((e) => CUBES.has(e.name)).map((e) => {
        const size = cubeSize(bot.entities[e.id]);
        return { size, distance: e.distance, reach: touchRadius(size) + CUBE_FIGHT_FROM };
      })
    });
  }

  /**
   * 25b (magmaFight.ts magmaFightHold): whether off_magma is held back now for a fight at hand on the magma (the knob on); cube1:
   * or for the swat of a small cube (`swat`: magmaSwatNow, its own knob), by the same hold.
   */
  private magmaFightHeld(atHand: string | null = this.magmaFightNow(), swat: string | null = null): boolean {
    const at = (magmaFightKnobs.fightOn ? atHand : null) ?? swat;
    if (at === null && !magmaFightKnobs.fightOn) return false;
    const { held, ...wait } = magmaFightHold(at !== null, this.magmaFightWait, Date.now());
    this.magmaFightWait = wait;
    return held;
  }

  /**
   * 25b (magmaFight.ts holdFightSneak): the sneak of the defend or the cube fight on the magma held while it runs, let go after;
   * a fight begun ends the wait for one (magmaFightWait).
   */
  private fightSneakNow(): void {
    const { bot } = this.host;
    const fight = !!this.current && MAGMA_FIGHTS.has(this.current.name);
    if (fight) this.magmaFightWait = { since: 0, seen: 0 };
    if (magmaFightKnobs.sneak && fight) holdFightSneak(bot);
    else releaseFightSneak(bot);
  }

  /**
   * A projectile coming at the bot is looked at as its position arrives, not at the next tick: the
   * shield needs 5 ticks up to block, and a fireball is 0.8 s from the blaze to the bot (5j).
   */
  private lastEarlyTick = 0;
  private readonly onProjectileMoved = (entity: Entity): void => {
    if (!this.timer || !isProjectile(entity) || Date.now() - this.lastEarlyTick < 50) return;
    // 20c (farBlaze.ts `known`): a blaze's fireball coming at the bot makes the blaze known as its place arrives.
    if (entity.name === "small_fireball") noteBlazeShots(this.host.bot);
    if (!carriesShield(this.host.bot) || !incomingProjectile(this.host.bot)) return;
    this.lastEarlyTick = Date.now();
    if (this.acting || this.host.busy) this.shieldBeside();
    else void this.tick();
  };

  /**
   * 20c3 (farBlaze.ts perceivedShotKnobs.vanilla): a blaze's shot heard out of the view (shotHeard) is answered as its sound
   * arrives, as a projectile's move is: the shield up and the turn toward the sound (shield.ts guardStep, the guard), not at the
   * next tick (a fireball from 8 off is on the bot in 0.7 s).
   */
  private readonly onShotHeard = (): void => {
    if (!this.timer) return;
    // 20c4 (shotSight.ts bigShotHeard): a ghast's or the dragon's shot heard: the turn toward it as it comes (no shield, 16q).
    this.turnToBigShot();
    if (Date.now() - this.lastEarlyTick < 50) return;
    // 20c4: an arrow's shot heard (shotSight.ts arrowShotHeard) answered as the blaze's.
    if (!carriesShield(this.host.bot) || !(shotHeard(this.host.bot) || arrowShotHeard(this.host.bot))) return;
    this.lastEarlyTick = Date.now();
    if (this.acting || this.host.busy) this.shieldBeside();
    else void this.tick();
  };

  /** 20c4: the last ghast's or dragon's shot heard turned to (its time). */
  private bigShotTurnedTo = 0;

  /** 30f: the shot last turned to beside a walk wedged (its time), and whether that turn is over; null: none. */
  private wedgeTurn: { t: number; over: boolean } | null = null;

  /**
   * 20c5 (shotSight.ts shotSightKnobs.lookPause, docs/phases/20c5.md): the fireball of a ghast's or the dragon's shot heard, turned to
   * inside a program whose look round holds for it, seen now: the tick at once, as its spawn seen wakes it (onSpawn), so the hit back
   * beside the program standing (16q) begins as it comes out of the forest's leaves 10 off (rim16q's walk: a tick later, 0.3 s
   * after, it burst at the bot first, thrown off the rim 2 of 4).
   */
  private readonly onBigShotSeen = (): void => {
    if (this.timer) void this.tick();
  };

  /**
   * 20c4 (shotSight.ts shotSightKnobs.ghasts, .dragon): a ghast's or the dragon's shot heard out of the view, an open line to the
   * shooter, its fireball not seen yet: the body turned toward its sound as a player turns (farBlaze.ts turnToShotHeard: aim.ts,
   * eased, at most 90 degrees a tick), so the fireball comes into the view and the reads of the ghasts (ghastDodge.ts, blastFloor.ts,
   * ghastHitBack.ts) and of the dragon (fireball.ts) answer it as before. No shield (16q). Not while a reaction or a fight holds
   * the body, beside a walk (8w: the walk goes on), with the hand in use (a bow drawn, a meal, a block placed or dug), a window
   * open, in bed or mounted. Not a reaction: nothing is cut for it. Once a shot.
   * 20c4's second cut (shotSightKnobs.turnBeside, docs/phases/20c4.md section 6): the reflexes' own meal, a quiet chore
   * (QUIET_CHORES, its hand free) and the guard's shield up do not keep the head from it: a player turns as he eats, at his chore
   * or behind his shield; the fireball once seen, the meal's cut (mealCut) and the chore's (choreUnderGhast) read it as the line
   * read it at its spawn (rim16q's pin: the meal on the rim, the fireball unseen till it burst; ghastDeadEnd9t's turns: early_gear
   * crafting under the shots). A program standing that steers the head is cut for the turn (rim16q's walk), not a declared wait.
   * 20c5 (shotSightKnobs.lookPause, docs/phases/20c5.md; the owner's answer to 20c4's question 5): not cut; the turn is made inside
   * the program, and its look round (frontSight.ts sweepHorizon, mc.pearlHunt's) holds for it a moment (shotSight.ts holdLookRound).
   */
  private turnToBigShot(): void {
    const { bot } = this.host;
    // 30f (edgeStep.ts edgeStepKnobs.wedged, docs/phases/30f.md): a shot turned to beside a walk wedged is turned to again while it
    // is still answered (its fireball not seen yet), once that turn is over: the wedged walk's own look (the plugin's at its next
    // node, each tick) takes the head back after the turn, and a fireball not in the view by then stayed unseen (the drill on z30f's
    // stand with one turn: 3 of 6 shots threw the bot into the lake), as 13z's chore's looks took it (choreGhast in tick()).
    if (this.wedgeTurn?.over) {
      this.bigShotTurnedTo = Math.min(this.bigShotTurnedTo, this.wedgeTurn.t - 1);
      this.wedgeTurn = null;
    }
    // 20c5 (shotSight.ts `unseenInView`, docs/phases/20c5.md, its follow-up): inside a program standing (not a declared mc.wait),
    // a shot heard in the view whose fireball is not seen is turned to as one out of the view, and the look round holds for it.
    const unseen = this.host.busy && declaredWait(bot) !== "mc.wait";
    const heard = bigShotHeard(bot) ?? (unseen ? bigShotHeardUnseen(bot) : null);
    if (!heard || heard.t <= this.bigShotTurnedTo) return;
    const beside = shotSightKnobs.turnBeside;
    const meal = beside && this.meal !== null && !this.current;
    const chore = beside && !!this.current && QUIET_CHORES.has(this.current.name);
    // 21g (dragonFight.ts portalFightKnobs.shotTurn): the dragon's shot heard in the portal fight, as beside any program (the
    // dragon shoots only in flight: the fight waits then, nothing holds the head).
    const portalShot = portalFightKnobs.shotTurn && heard.family === "dragon" && !!this.host.activity.portalFight;
    if ((!meal && !chore && (this.acting || this.current || this.takeover)) || this.fall.active || (this.host.activity.fighting && !portalShot)) return;
    if (!bot.entity || bot.targetDigBlock || bot.currentWindow || bot.isSleeping || (bot as unknown as { vehicle?: unknown }).vehicle) return;
    if (bot.usingHeldItem && !meal && !(beside && guardUp(bot))) return;
    // 13o2 (edgeStep.ts edgeStepKnobs.turn, docs/phases/13o2.md): the walk's tower and bridge step hold the bot at its stand
    // looking down (13o's edge step): beside them the turn is made inside the program, so the fireball comes into the view.
    // 30f (edgeStep.ts edgeStepKnobs.wedged, docs/phases/30f.md): the walk wedged holds the bot at its stand as the edge step does.
    const walking = bot.controlState ? walkingNow(bot) : !!bot.pathfinder?.isMoving();
    const edgeStep = walking && bot.controlState ? edgeStepNow(bot) : null;
    const besideWedge = walking && !!bot.controlState && edgeStep === null && this.host.busy && walkWedgedNow(bot);
    if (walkHoldsTurn(walking, this.host.busy, edgeStep ?? (besideWedge ? "the walk wedged" : null))) return;
    if (!meal && (this.handLock ??= this.host.context(new AbortController().signal).hand).locked) return;
    this.bigShotTurnedTo = heard.t;
    this.endSoundTurn();
    const what = heard.family === "dragon" ? "the dragon's" : "a ghast's";
    // 20c4's second cut (turnBeside; rim16q's walk, z16g-s8's rim in mc.pearlHunt: its look round swept the head on past the
    // sound before the fireball came out of the trees, thrown off the rim): a program standing that steers the head itself is cut
    // for the turn, as the line's hit back cut it for the fireball read at its spawn; not a declared wait (mc.wait leaves the head
    // free, 12m).
    // 20c5 (shotSightKnobs.lookPause; the owner: "programs that steer the head (pearlHunt) are no longer cut at a ghast's shot
    // heard; the look round stops for a moment, then the hunt goes on"): not cut; the turn is made inside the program, and a look
    // round under way holds while it turns and its shot is answered (shotSight.ts lookRoundHeld), then goes on.
    const inside = beside && this.host.busy && declaredWait(bot) !== "mc.wait";
    const pause = inside && shotSightKnobs.lookPause;
    if (inside && !pause) this.host.interrupt(`${what} shot heard ${Math.round(heard.distance)} blocks away out of the view: the turn toward it`);
    tellSoundTurn(bot, `turning toward ${what} shot heard ${Math.round(heard.distance)} blocks away (${heard.sound})${pause ? ", inside the program: its look round held" : ""}`);
    // 30f: beside the walk wedged the turn keeps its last look a few ticks against the plugin's look at its next node.
    const turning = turnToShotHeard(bot, heard, besideWedge ? WEDGE_TURN_KEEP_TICKS : 0);
    if (pause) holdLookRound(bot, heard.t, turning);
    // 30f: beside the walk wedged, the turn's end noted (turned to again above while the shot is still answered).
    if (besideWedge) {
      const mark = { t: heard.t, over: false };
      this.wedgeTurn = mark;
      const over = (): void => {
        mark.over = true;
      };
      turning.then(over, over);
    } else this.wedgeTurn = null;
  }

  /** The body's hand lock (a meal, a shot, a block placed or dug, a fight hold it). */
  private handLock: { locked: boolean } | null = null;

  /** 19e3: when the trace's line on the walls left to the walk out was last said. */
  private wallsLeftSaid = 0;

  /**
   * 19e3 (spawnerWalk.ts wallsOut, docs/phases/19e3.md): the walls left to the walk out by a blaze spawner (the lock, the
   * program's mc.goTo or the hunt's walk out under way, healed): no roof_up; said as a walls line every 5 s at most.
   */
  private wallsLeftToTheWalk(): boolean {
    const { bot } = this.host;
    if (!spawnerWalkKnobs.wallsOut || !this.host.busy) return false;
    const why = wallsLeftOf(bot, callsInFlight(bot).includes("goTo") || walkingOutNow(bot));
    if (why === null) return false;
    if (Date.now() - this.wallsLeftSaid >= 5000) {
      this.wallsLeftSaid = Date.now();
      const feet = bot.entity.position.floored();
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("walls", `at (${feet.x}, ${feet.y}, ${feet.z}): roof_up left to ${why}`);
    }
    return true;
  }

  /**
   * The shield beside whatever steers the bot (5l: in the 5j review runs the guard, a reaction of its
   * own, ran 0 to 4 times in the minute before each blaze death with the kit; it did not run while
   * take_cover, out_of_fire, a flight or a meal steered the bot, nor beside a program that walked).
   * Up while a shot comes at the bot (shield.ts guardStep), facing it, half a second after; not while
   * the hand is in use (a meal, a bow, a block placed or dug: their use goes first), a fight keeps
   * its own shield, or a reaction gets the bot out of lava, fire, water or a wall.
   */
  private shieldBeside(): boolean {
    const { bot } = this.host;
    if (!carriesShield(bot) || this.host.activity.fighting) return false;
    // 5w: no shield while the blaze cage farms (the owner's word: attack directly); the cage block below.
    if (cagePhase(bot)?.phase === "farm") return false;
    const hand = (this.handLock ??= this.host.context(new AbortController().signal).hand);
    const reaction = this.current?.name;
    // 19e3 (spawnerWalk.ts shieldDown, docs/phases/19e3.md): on the walk out by a blaze spawner the plugin's dig takes the hand:
    // the guard's shield lowered for it (a player cannot dig with it raised), not forgotten up (the walk on at a fifth of its pace
    // after the dig, nobody to lower it); the guard raises it again after. The plugin's blocks (its pillar, its bridging) as before.
    if (!hand.locked && bot.targetDigBlock && spawnerWalkKnobs.shieldDown && spawnerWalkOf(bot) !== null) {
      endGuard(bot);
      return false;
    }
    if (hand.locked || bot.targetDigBlock) {
      forgetGuard(bot);
      return false;
    }
    // 7a: a creeper's blast is met by creeper.ts alone, its run and its shield toward it. Beside it the guard turned
    // the bot to a skeleton's draw, the run's way with it and then the shield (z1m-s1 at 86.3 min: the blast through
    // the raised shield, 6.8 lost). A shield the guard had up is the reaction's now: forgotten, not lowered.
    if (reaction === "creeper_blast") {
      forgetGuard(bot);
      return false;
    }
    // 8v: the skeletons' fight keeps its own shield (shooterFight.ts): none beside it while it strikes.
    // 12b: the hit back holds the sword for its swing (a player blocking cannot strike).
    // 13o: the bow's draw at a ghast holds the hand too (ghastBow.ts).
    // span1: face_ghast holds the sword for its swing too (ghastBridge.ts).
    if (reaction !== undefined && (LIFE_SAVING.has(reaction) || reaction === "guard" || reaction === "fight_shooters" || reaction === "hit_back" || reaction === "shoot_ghast" || reaction === "face_ghast" || RUNNING.has(reaction))) {
      // shield2 (shield.ts shieldHoldKnobs, guardAtReaction; docs/phases/shield2.md): the guard's shield up as fight_shooters
      // is chosen stays up for the fight to take as it begins, not lowered for its block phase to raise it again (a fresh use,
      // its 5 ticks again).
      if (reaction !== "guard" && guardAtReaction(reaction) === "end") endGuard(bot);
      return false;
    }
    // 8w, the owner's word (ghastDodge.ts): a ghast's fireball is walked on from, beside a walk the shield down for it
    // (a raised shield slows the walk to a fifth).
    if (isGhastFireball(incomingProjectile(bot)) && walkingNow(bot)) {
      endGuard(bot);
      return false;
    }
    // 15l (useSlow.ts): not raised in a walk's jump or drop (the bot off the ground beside a walk): at a fifth of the pace the
    // flight's keys leave a jump short; jumps.ts holdJumps lowers it at the take-off, it comes up again on the landing.
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
    if (useSlowKnobs.on && useSlowKnobs.jumps && e && !e.onGround && !e.isInWater && !e.isInLava && walkingNow(bot) && !guardUp(bot)) return false;
    // 20c4 (shotSight.ts shotSightKnobs.coverWalk, docs/phases/20c4.md section 6): take_cover's walk out of the shooter's sight
    // goes on at an arrow's shot heard only (the shield up slows it to a fifth, the turn steers it back): skeletonReach9z's
    // bridge; the arrow once seen and a bow drawn in the view as the line.
    if (reaction === "take_cover" && shotSightKnobs.coverWalk && walkingNow(bot) && arrowHeardOnly(bot, (e) => mobKnown(bot, e))) {
      endGuard(bot);
      return false;
    }
    // 12m: turned to a bow drawn or a burst due only from a mob the bot knows of (mobKnown.ts). 14f (fortressTour.ts
    // shotsOnly): beside the fortress tour's walk no burst due, a shot in flight only (z13q-s7 at 173 min: the walk stood, the
    // shield up to each burst of a blaze out of reach).
    // wedge2 (wedge.ts shieldOnWalk, docs/phases/wedge2.md, the owner's word on wedge1's question 1): beside a program's walk a
    // shield left up by nobody (the guard's own, forgotten above where the plugin's dig took the hand; a reaction's end) is the
    // guard's again where it raises for a shot now (guardStep's `adopt`: up already, faced to the shot, lowered after its quiet
    // time); where it does not, the walk lowers it (nav.ts runGoal, wedge.ts lowerLeftUpOnWalk).
    const adopt = wedgeKnobs.shieldOnWalk && this.host.busy && walkingNow(bot) && shieldLeftUp(bot, reaction !== undefined);
    return guardStep(bot, (e) => mobKnown(bot, e), !tourShotsOnly(bot), adopt);
  }

  /** 12o: when each small magma cube was last swatted (smallCubes.ts); the blow last said unswatted (its time). */
  private readonly swatted = new Map<number, number>();
  private swatSkipSaid = 0;

  /** 12o: what the swat of the mob that struck the bot last reads now (smallCubes.ts swatWhyNot); its entity and its reach. */
  private swatView(hitBy: { id: number; t: number }, wanted: boolean, now: number): { state: SwatState; cube: Entity | undefined; reach: ReturnType<typeof entityInReach> | null } {
    const { bot } = this.host;
    const cube = bot.entities[hitBy.id];
    const hand = (this.handLock ??= this.host.context(new AbortController().signal).hand);
    const reach = cube && now - hitBy.t <= SWAT_WITHIN_MS ? entityInReach(bot, cube) : null;
    const state: SwatState = {
      hitBy,
      now,
      cube,
      dead: !cube || isDead(bot, cube) || !!deathOf(bot, cube.id),
      wanted,
      inReach: !!reach?.ok,
      fighting: this.host.activity.fighting,
      handBusy: hand.locked || !!bot.targetDigBlock || bot.usingHeldItem,
      sweepsANeutral: !!cube && !!reach?.ok && sweepWouldHit(bot, cube) !== null,
      airborne: !bot.entity.onGround,
      lastSwat: this.swatted.get(hitBy.id) ?? 0
    };
    return { state, cube, reach };
  }

  /**
   * cube1 (smallCubes.ts swatFirst, docs/phases/cube1.md): the small magma cube whose swat off_magma waits for (it comes now or is
   * under way), or null (the knob off, no such swat).
   */
  private magmaSwatNow(): string | null {
    const { bot } = this.host;
    if (!swatFirstKnobs.on || this.acting || !bot.entity) return null;
    const hitBy = lastAttacker(bot);
    if (!hitBy) return null;
    const { state, cube } = this.swatView(hitBy, stepWantsCubes(bot), Date.now());
    if (!cube || !swatFirst(state)) return null;
    const text = `the swat of a small magma_cube #${cube.id} ${cube.position.distanceTo(bot.entity.position).toFixed(1)} off first`;
    // For the trace: once a blow.
    if (hitBy.t !== this.swatFirstSaid) {
      this.swatFirstSaid = hitBy.t;
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("cube_swat", `off_magma waits: ${text}`);
    }
    return text;
  }
  private swatFirstSaid = 0;
  /** 13o: no shot at a ghast before this (ghastBow.ts): the program goes on a moment after each answer. */
  private ghastBowQuietUntil = 0;

  /**
   * 12o, the owner's word (smallCubes.ts): a small magma cube that just struck the bot, struck once where the bot stands,
   * turned to it as a player turns (17i2: with the best weapon taken first where the item in hand would not kill it, a melon
   * slice or the hand never does, a pickaxe only charged: smallCubes.ts swatWeapon). Not a reaction: beside a program the program goes on,
   * between programs nothing waits. Not while the hand is busy (a block placed or dug, a meal, a bow, the shield up for a
   * shot: those go first), a fight holds the bot (its cubes are its own), the bot is in the air (the turn would steer a
   * jump's keys), or the sword's sweep would hit a neutral. The
   * blow counts as answered (no answer_hit for it). True when it struck.
   */
  private swatSmallCube(hitBy: { id: number; t: number } | null, wanted: boolean): boolean {
    const { bot } = this.host;
    if (!hitBy || this.acting) return false;
    const now = Date.now();
    const { state, cube, reach } = this.swatView(hitBy, wanted, now);
    const why = swatWhyNot(state);
    if (why !== null || !cube || !reach?.ok) {
      // For the trace: a small cube's blow left unswatted, and why (once a blow; not for a blow swatted already or gone stale).
      if (why !== null && why !== "no blow lately" && why !== "swatted just now" && why !== "not a small cube let be" && hitBy.t !== this.swatSkipSaid) {
        this.swatSkipSaid = hitBy.t;
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("cube_swat", `a small magma_cube #${hitBy.id}'s blow not answered yet: ${why}`);
      }
      return false;
    }
    // 17i2, the owner's word (smallCubes.ts letBeKnobs.sword): the item in hand that would not kill it (a melon slice, the hand, a
    // pickaxe just taken) gives way to the best weapon first, the strike after its arming (swatWith, under the hand).
    const weapon = swatWeapon(bot.heldItem?.name, msCharged(bot, now), chooseWeapon(bot));
    // The swap waits while the walk digs or places a block (the pathfinder's own use of the hand, not under the hand lock).
    if (weapon && (bot.pathfinder?.isMining?.() || bot.pathfinder?.isBuilding?.())) {
      if (hitBy.t !== this.swatSkipSaid) {
        this.swatSkipSaid = hitBy.t;
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("cube_swat", `a small magma_cube #${hitBy.id}'s blow not answered yet: the walk digs or places (${weapon} to be taken)`);
      }
      return false;
    }
    if (!weapon) {
      void bot.lookAt(reach.point, true).catch(() => undefined);
      bot.attack(cube);
      noteStrike(bot);
    }
    this.swatted.set(cube.id, now);
    if (this.swatted.size > 64) this.swatted.delete(this.swatted.keys().next().value as number);
    // Its blow answered: no answer_hit's fight for it.
    this.unanswered = this.unanswered.filter((h) => h.id !== cube.id);
    if (weapon) {
      void this.swatArmed(cube.id, weapon, hitBy.t);
      return true;
    }
    const p = cube.position;
    const held = bot.heldItem?.name ?? "the hand";
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("cube_swat", `a small magma_cube #${cube.id} struck the bot ${((now - hitBy.t) / 1000).toFixed(1)} s ago: struck once with ${held} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}), ${p.distanceTo(bot.entity.position).toFixed(1)} off, ${this.host.busy ? "beside the program" : "between programs"}; health ${Math.round(bot.health * 10) / 10}`);
    return true;
  }

  /**
   * pvp1, the owner's word (playerFoe.ts): a real player's hit is struck back once, where the bot stands and with what it
   * holds, turned to the player as a player who is punched turns. Not a reaction: beside a program the program goes on,
   * between programs nothing waits. Only for a bot the watch of players' hits is on for (`npm run agent`); a player that is a
   * foe is the reactions' (a hostile to them), not this. Not while a reaction has the body, a fight runs, the hand is busy (a
   * block dug or placed, a meal, the bow, the shield up), the bot is in the air under a program (a jump of its walk), or the
   * sword's sweep would hit a neutral mob. Struck as the hit comes (onPlayerHit: the hit's push carries the bot 2 blocks off,
   * out of reach by the next tick), and tried on at each tick for 2.5 s; a hit it could not answer by then is said once.
   */
  private strikeBack(): void {
    const { bot } = this.host;
    const hit = lastPlayerHit(bot);
    if (!hit) return;
    const now = Date.now();
    const answered = playerHitAnswered(bot);
    if (hit.t <= answered) return;
    if (hit.t !== this.strikeFor) {
      this.strikeFor = hit.t;
      this.strikeHeld = null;
    }
    const player = bot.entities[hit.id];
    const there = !!player && !isDead(bot, player);
    const hand = (this.handLock ??= this.host.context(new AbortController().signal).hand);
    const reach = there ? entityInReach(bot, player) : null;
    const why = strikeBackWhyNot({
      hit,
      now,
      answered,
      there,
      inReach: !!reach?.ok,
      reacting: this.acting,
      fighting: this.host.activity.fighting,
      handBusy: hand.locked || !!bot.targetDigBlock || bot.usingHeldItem,
      sweepsANeutral: there && !!reach?.ok && sweepWouldHit(bot, player) !== null,
      // Between programs the air is the hit's own push; under a program it may be a jump of its walk.
      airborne: !bot.entity.onGround && this.host.busy
    });
    if (why !== null || !player || !reach?.ok) {
      // Over for this hit: a foe's is the reactions'; one too long ago is said once, with what held the hand back last.
      if (why === "a foe: the reflexes fight it" || why === "the player is gone") strikeBackDone(bot, hit.t);
      else if (why === "too long ago") {
        strikeBackDone(bot, hit.t);
        this.host.addEvent("strike_back", `the player ${hit.by}'s hit was not struck back: ${this.strikeHeld ?? "no chance within 2.5 s"}`);
      } else if (why !== null) this.strikeHeld = why;
      return;
    }
    strikeBackDone(bot, hit.t);
    try {
      void bot.lookAt(reach.point, true).catch(() => undefined);
      bot.attack(player);
    } catch (error) {
      // The player rules refused the hit after all (out of sight by now): said, never thrown into the hurt's own handler.
      this.host.addEvent("strike_back", `the player ${hit.by}'s hit was not struck back: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    noteStrike(bot);
    this.host.addEvent("strike_back", `the player ${hit.by} hit you: struck back once with ${bot.heldItem?.name ?? "the hand"}, ${this.host.busy ? "beside the program" : "between programs"}`);
  }
  /** pvp1: what held the blow back at the last look (for the line when a hit goes unanswered). */
  private strikeHeld: string | null = null;
  private strikeFor = 0;
  /** pvp1: the hit as it comes (playerFoe.ts PLAYER_HIT_EVENT): the blow back at once; the ticks try on when it could not be then. */
  private readonly onPlayerHit = (): void => {
    if (this.timer && this.host.bot.entity && this.host.bot.health > 0) this.strikeBack();
  };

  /** 17i2: the swat with `weapon` taken first (smallCubes.ts swatWith), under the hand (its wait for the hand cut short); its line for the trace. */
  private async swatArmed(id: number, weapon: string, blowAt: number): Promise<void> {
    const { bot } = this.host;
    const ctx = this.host.context(new AbortController().signal);
    let text: string;
    try {
      text = (await ctx.hand.run(() => swatWith(ctx, id, weapon), { ms: 300, what: "the swat" })).text;
    } catch (error) {
      text = `not struck: ${error instanceof Error ? error.message : String(error)}`;
    }
    const p = bot.entities[id]?.position;
    const where = p && bot.entity ? ` at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}), ${p.distanceTo(bot.entity.position).toFixed(1)} off` : "";
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("cube_swat", `a small magma_cube #${id} struck the bot ${((Date.now() - blowAt) / 1000).toFixed(1)} s ago: ${text}${where}, ${this.host.busy ? "beside the program" : "between programs"}; health ${Math.round(bot.health * 10) / 10}`);
  }

  /**
   * A reaction does not outlive the bot: one that was running at a death went on after the respawn,
   * in the overworld, with the End's picture of the world (4i round 1 run 3: the breath reflex's way
   * out walked and dug at the spawn, and the bot fell 27 blocks there five times).
   */
  private readonly onDeath = (): void => {
    this.current?.controller.abort("the bot died");
    // rloop1 (reactionLock.ts): what circled and what waits is forgotten with the death.
    this.locks.reset();
    // 6t: a respawn is a fresh start: what it carries next is new, so is the arming's count.
    this.armFailures = 0;
    this.armAgainAt = 0;
    forgetSwordFailures(this.host.bot);
    forgetGearFailures(this.host.bot);
    forgetDiamondFailures(this.host.bot);
    if (this.sneakOnMagma) {
      this.sneakOnMagma = false;
      this.host.bot.setControlState("sneak", false);
    }
  };

  /**
   * 6a, hits no reflex answers (r1 R187: 18 hits of a zombie in 35 s of a digDown, health 20 to 0,
   * not one reaction, the cause not in the trace). Each hit the server names a source for (not a
   * player), as its packet comes: a reaction running then, or one that starts later, answers it. Three
   * unanswered within UNANSWERED_MS: an event with the reflexes' state (what held them, and what the
   * client knows of the attacker), once in UNANSWERED_AGAIN_MS; and the bot turns to the attacker and
   * fights it as a player who feels the hits from behind does (runs at low health), unless a fall is
   * being broken. A meal under way is ended for it.
   */
  private unanswered: Array<{ t: number; id: number; name: string; known: boolean }> = [];
  /** 7i: when an air reaction (surface) and a free_head were last seen under way: hurts before are theirs. */
  private airSince = { drown: 0, in_wall: 0 };
  /** head2 (suffocation.ts headReaction): the last free_head on a boat's top ended with the head still in its block. */
  private headKeptOnBoat = false;
  /** lavaedge1: when escape_lava was last seen under way: lava hurts before are its. */
  private lavaSince = 0;

  /**
   * lavaedge1 (lavaHurts.ts): a lava hurt within its window that no escape_lava answers (none under way, none begun since),
   * with the body still at a lava cell (the owner's limit: a body that burns away from lava keeps the fire's reactions).
   */
  private lavaHurtUnanswered(): boolean {
    if (!lavaEdgeKnobs.hurt) return false;
    const answering = this.current?.name === "escape_lava";
    if (answering) this.lavaSince = Date.now();
    return unansweredLavaHurt(lavaHurtsOf(this.host.bot), Date.now(), this.lavaSince, answering) !== null && botAtLava(this.host.bot);
  }

  /** 7i: drowning or in-wall hurts that no air reaction answers (airHurts.ts): the reason to take over all the same; null otherwise. */
  private airHurtUnanswered(drowning: boolean, walled: string | null): { kind: "drown" | "in_wall"; why: string } | null {
    const { bot } = this.host;
    const now = Date.now();
    const name = this.current?.name;
    if (name === "surface") this.airSince.drown = now;
    if (name === "free_head") this.airSince.in_wall = now;
    if (drowning || walled) return null;
    const u = unansweredAirHurts(airHurtsOf(bot), now, this.airSince, { drown: name === "surface", in_wall: name === "free_head" });
    if (!u) return null;
    const what = u.kind === "drown" ? "drowning" : "in-wall";
    return { kind: u.kind, why: `${u.count} ${what} hurts in ${AIR_HURT_WINDOW_MS / 1000} s with no reaction to them (air ${bot.oxygenLevel}/20)` };
  }
  private lastUnansweredEvent = 0;
  private lastReactionStart = 0;
  private readonly onDamageEvent = (packet: { entityId: number; sourceCauseId: number; sourceDirectId?: number }): void => {
    const { bot } = this.host;
    if (!this.timer || !bot.entity || packet.entityId !== bot.entity.id || !(packet.sourceCauseId > 0)) return;
    const id = packet.sourceCauseId - 1;
    const source = bot.entities[id];
    if (source === bot.entity || (source && !isMob(bot, id))) return;
    const now = Date.now();
    // 9m: a mob's own blow (its cause the direct source: not an arrow, a fireball or a potion of it) for the watch of
    // standing while struck (hurtStanding.ts).
    const blow = packet.sourceDirectId === undefined || packet.sourceDirectId === packet.sourceCauseId;
    // 12r: a blow of the kin (kinStand.ts), for the flight's reading at its end.
    if (blow && source?.name && STAND_KIN.has(source.name)) this.kinBlows = [...this.kinBlows.filter((t) => now - t <= 60_000).slice(-15), now];
    if (this.current) {
      this.unanswered = [];
      if (blow) this.stand?.hit(now);
      return;
    }
    // 9m: a blow between two reactions, for the next one's watch (STAND_CHAIN_MS).
    if (blow && this.standCarry && now - this.standCarry.at <= STAND_CHAIN_MS) this.standCarry.hits.push(now);
    // gap1 (handOver.ts gapKnobs.hitTick; tobycm1 run 19: a hoglin's hit, 4.1 to 2.2, in a meal's quiet second, the flight 0.7 s
    // on; 42, 11-r3, 24 in the quiet half second after a reaction): a mob's hit with no reaction under way ends any quiet, and
    // the tick reads the bot one server tick on (the hit's health come), not up to a quarter second on.
    // Not a blaze's, nor with the body held by rules of its own (the cage, walls round it, a skill's fight: ownRulesNow).
    if (gapKnobs.hitTick && source && !OWN_RULES_KINDS.has(source.name ?? "") && !this.hitTickPending && this.ownRulesNow() === null) {
      gapTrace(`hit's tick: ${source.name ?? "a mob"}`);
      this.quietUntil = 0;
      this.hitTickPending = true;
      setTimeout(() => {
        this.hitTickPending = false;
        if (this.timer !== null) void this.tick();
      }, HIT_TICK_MS);
    }
    this.unanswered = this.unanswered.filter((h) => now - h.t <= UNANSWERED_MS && h.t > this.lastReactionStart);
    this.unanswered.push({ t: now, id, name: source?.name ?? "unknown", known: !!source });
    if (this.unanswered.length < UNANSWERED_HITS) return;
    // Let this hit's health and the tick's own answer come first (the defend reflex starts within a tick).
    setTimeout(() => this.answerUnanswered(), 300);
  };

  private answerUnanswered(): void {
    const { bot } = this.host;
    const now = Date.now();
    if (!this.timer || !bot.entity || bot.health <= 0 || this.current) return;
    const hits = this.unanswered.filter((h) => now - h.t <= UNANSWERED_MS && h.t > this.lastReactionStart);
    if (hits.length < UNANSWERED_HITS) return;
    const last = hits[hits.length - 1];
    const entity = bot.entities[last.id];
    // Hits left unanswered by design are none of this: a fight running (the program's own attack, a
    // reflex's), the blaze cage's, a hovering shooter or a ghast (not gone after: cover and the shield are
    // their answers), the dragon (the program's), the bot in walls round it.
    // 26a: nor a creaking bound to its heart's (face_creaking answers its blows).
    // wither1: nor the wither's skulls in its fight (the golems fight it).
    if (this.host.activity.fighting || cagePhase(bot) || witherPhase(bot) || NOT_CHASED.has(last.name) || NO_MELEE.has(last.name) || LEFT_TO_THE_PROGRAM.has(last.name) || sealedAround(bot) || creakingLetBe(entity, creakingSightOf(bot))) return;
    const r1 = (v: number): number => Math.round(v * 10) / 10;
    const where = entity?.position
      ? `at (${r1(entity.position.x)}, ${r1(entity.position.y)}, ${r1(entity.position.z)}), ${r1(entity.position.distanceTo(bot.entity.position))} off, ${entityInReach(bot, entity).ok ? "in reach" : "out of reach"}, ${entityInSight(bot, entity) ? "in sight" : "out of sight"}, ${describeEntity(bot, entity).kind}${isDead(bot, entity) ? ", dead" : ""}`
      : "not known to the client";
    const held = [
      this.acting ? (this.meal ? "a meal under way" : "a reflex acting") : null,
      this.fall.active ? "a fall being broken" : null,
      now < this.quietUntil ? `quiet for ${this.quietUntil - now} ms` : null,
      sealedIn(bot) ? "sealed in" : null,
      this.host.busy ? "a program running" : null,
      this.handLock?.locked ? "the hand held" : null,
    ].filter(Boolean);
    if (now - this.lastUnansweredEvent >= UNANSWERED_AGAIN_MS) {
      this.lastUnansweredEvent = now;
      this.host.addEvent("hit_unanswered", `${hits.length} hits in ${r1((now - hits[0].t) / 1000)} s by ${[...new Set(hits.map((h) => `${h.name} #${h.id}`))].join(", ")} with no reflex answering; the last one ${where}; health ${r1(bot.health)}/20; the reflexes: ${held.length ? held.join(", ") : "nothing held them"}`);
    }
    if (this.fall.active) return;
    // 17i2 (smallCubes.ts letBeKnobs.meal): blows of small cubes let be cut no meal (the swat answers them after it).
    const mealLetBe = this.meal ? this.mealLetsBe() : null;
    if (this.meal && !hits.every((h) => mealLetBe?.(h.id))) {
      this.meal.controller.abort("hit with no answer");
      this.meal = null;
      this.acting = false;
    }
    if (this.acting) return;
    if (!entity || isDead(bot, entity)) return;
    // 12o (smallCubes.ts): a small magma cube let be whose blows the swat could not answer (the hand busy all along): struck
    // once where the bot stands, not the fight with every cube about.
    if (cubeLetBe(entity, stepWantsCubes(bot))) {
      void this.takeOver("answer_hit", `${hits.length} hits by a small magma_cube in ${r1((now - hits[0].t) / 1000)} s with no answer: struck once`, 4000, (ctx) => swatOnce(ctx, entity.id), entity.id);
      return;
    }
    // 6d: a drowned in the water, or the bot in it, is got away from, not fought (waterThreats.ts).
    // drw2 (drownedReach.ts drownedReachKnobs.shore): but one in the water within the sword's reach of the bot on dry land is
    // struck from where the bot stands (below), never followed.
    if (drownedLeftAlone(bot, entity)) return;
    const shore = strikableFromShore(bot, entity);
    // 7o: one never fought (ALWAYS_FLEE: a polar bear, an iron golem) is run from as at low health.
    const low = bot.health <= fleeAt(bot) || alwaysFled(entity.name);
    const trail = low ? this.retreatTrail() : null;
    // 7b: a shooter across a drop the health does not outlive (fightEdge.ts): out of its sight, not the chase.
    const across = low ? null : shooterAcrossDrop(bot, entity);
    // 9z: a skeleton the cycle found out of reach on foot (OutOfReach) the same.
    const reachless = low || across !== null ? null : this.outOfReach.holds(entity.id);
    // 8v6 (shooterFight.ts heldCoverKnobs.answerHit, docs/phases/8v6.md; the owner's word on 8v4's question 4): a skeleton whose
    // defend is held for a blaze (8v4) is not chased here either (8v4's fix, once in 36 reps: 8 s walking at it out of reach,
    // burning, 16 to 12): out of its sight as the defend's cover (and 9z's above).
    const besideBlaze = coverWhileHeld({ held: low || across !== null || reachless ? null : this.defendBesideBlaze({ id: entity.id, name: entity.name ?? "" }), via: "answer_hit" });
    const blazeEyes = besideBlaze ? this.blazeEyesBeside() : undefined;
    const coverTrail = across !== null || reachless || besideBlaze ? this.trail.slice() : [];
    void this.takeOver("answer_hit", `${hits.length} hits by ${entity.name ?? "a mob"} in ${r1((now - hits[0].t) / 1000)} s with no answer`, 20000, async (ctx) => {
      if (low) return `${await flee(ctx, trail, this.rewind)}; ${await recover(ctx)}`;
      if (across !== null) return `across a drop of ${across}, not gone after: ${await takeCover(ctx, entity.id, coverTrail)}`;
      if (reachless) return `${OUT_OF_REACH} (${reachless.why}), not gone after: ${await takeCover(ctx, entity.id, coverTrail)}`;
      if (besideBlaze) return `out of the sword's reach beside a blaze, not gone after: ${await takeCover(ctx, entity.id, coverTrail, SKELETON_EYES, blazeEyes, true)}`;
      // 10l: an enderman by its own fight (turned to by its feet: its eyes looked into at hand send it off).
      if (endermanHere(bot, entity.name)) return `fought it: ${await fightEndermanThenPearl(ctx, entity.id, 15000)}`;
      // drw2: a drowned in the water in reach from dry land: struck from where the bot stands, not mc.attack's chase.
      if (shore) return strikeFromShore(ctx, entity.id);
      // Turned to it, as a player who feels a hit from behind turns to it, then fought.
      await bot.lookAt(entity.position.offset(0, (entity.height ?? 1.8) * 0.85, 0), true).catch(() => undefined);
      const result = await attack(ctx, entity.id, { timeoutMs: 15000, heal: false });
      return `turned to it and fought it: killed ${result.killed}`;
    }, entity.id);
  }

  /** A cloud or a dragon fireball appearing by the bot is looked at at once, not at the next tick (4p: a fresh cloud first harms a second after its burst; the tick took 250 to 300 ms of it). 7n: a ghast's fireball too (blastFloor.ts). */
  private readonly onSpawn = (entity: Entity): void => {
    if ((entity.name === "area_effect_cloud" || entity.name === "dragon_fireball" || entity.name === "fireball") && this.host.bot.entity && entity.position.distanceTo(this.host.bot.entity.position) <= 64) {
      // 20c4 (shotSight.ts shotSightKnobs.ghasts, .dragon): in the vanilla profile a fireball's spawn wakes the tick only when it is
      // seen there (shotSight.ts watchShots noted it at its spawn); one out of the view is answered by its shot heard.
      if (entity.name !== "area_effect_cloud" && !projectilePerceived(this.host.bot, entity)) return;
      void this.tick();
    }
  };

  /** Stops the reflexes, including a reaction that is running; settled() resolves once it has let go. */
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.fall.stop();
    this.host.bot.removeListener("death", this.onDeath);
    (this.host.bot as unknown as { removeListener(event: string, listener: () => void): void }).removeListener(PLAYER_HIT_EVENT, this.onPlayerHit);
    (this.host.bot._client as typeof this.host.bot._client | undefined)?.removeListener("damage_event", this.onDamageEvent);
    this.host.bot.removeListener("entitySpawn", this.onSpawn);
    this.host.bot.removeListener("entityMoved", this.onProjectileMoved);
    this.host.bot.removeListener("blaze_shot_heard" as never, this.onShotHeard as never);
    this.host.bot.removeListener("shot_heard" as never, this.onShotHeard as never);
    this.host.bot.removeListener("big_shot_seen" as never, this.onBigShotSeen as never);
    this.host.bot.removeListener("physicsTick", this.holdSneakOnMagma);
    this.stopShieldWatch?.();
    this.stopShieldWatch = null;
    this.stopWeaponWatch?.();
    this.stopWeaponWatch = null;
    this.endSoundTurn();
    if (this.sneakOnMagma) {
      this.sneakOnMagma = false;
      this.host.bot.setControlState("sneak", false);
    }
    releaseFightSneak(this.host.bot);
    this.current?.controller.abort("reflexes stopped");
  }

  /** 11y: why the rim watch holds (blazeRim.ts), for the guard's words; when it was last told in the trace. */
  private rimWhy: string | null = null;
  private rimToldAt = 0;
  /** 11y: the rim watch's reading this tick (blazeAtRim), for the step off the rim. */
  private rimBlaze: RimBlaze | null = null;
  /** 11y: no step off a blaze's rim again before this (one that did not get there is not tried at once again). */
  private rimStepQuietUntil = 0;

  /**
   * 11y: the step off a blaze's rim (edge.ts stepOffBlazeRim) wanted now: the rim watch's blaze this tick, its hit's push
   * deadly where the bot stands, a stand within 2 where it is not (blazeClearStand), between programs or beside a program that
   * does not walk, no fight, no mob that strikes at hand, not sealed in, not in the blaze cage's phases, the hand free, not
   * within RIM_STEP_QUIET_MS of the last.
   */
  private rimStepNow(hostiles: ReadonlyArray<{ distance: number; name: string }>, hittable: (e: never) => boolean, sealed: boolean): { blaze: number; cell: Vec3; why: string } | null {
    const { bot } = this.host;
    // Only off a stand whose hit's push is deadly; on one where it is a drop that hurts the watch's shield.
    const blaze = this.rimBlaze?.deadly ? this.rimBlaze.blaze : null;
    if (!blaze?.position || !this.rimWhy || sealed || Date.now() < this.rimStepQuietUntil || this.host.activity.fighting) return null;
    if (!bot.entity?.onGround || (this.host.busy && walkingNow(bot))) return null;
    // Not while the blaze cage builds or farms (its walls and its own rules, 10e), nor with the hand held (a block placed, a dig).
    if (cagePhase(bot) || (this.handLock ??= this.host.context(new AbortController().signal).hand).locked || bot.targetDigBlock) return null;
    if (hostiles.some((e) => e.distance <= DEFEND_RANGE && !NO_MELEE.has(e.name) && hittable(e as never))) return null;
    const cell = blazeClearStand((p) => bot.blockAt(p), bot.entity.position, blaze.position, bot.health);
    if (!cell) return null;
    return { blaze: blaze.id, cell, why: `${this.rimWhy}: a stand within ${RIM_STAND_REACH} where it does not` };
  }

  /**
   * 11y (z11c-s2r2): the rim watch (shield.ts watchRim) renewed while a blaze in sight has the bot on a stand where its
   * fireball's open hit carries it over a deadly edge (blazeAtRim); a shield carried. A `blaze_rim` line for the trace once in
   * RIM_TOLD_MS.
   */
  private noteRimBlaze(): void {
    const { bot } = this.host;
    this.rimBlaze = null;
    if (!carriesShield(bot)) return;
    const rim = blazeAtRim(bot);
    this.rimBlaze = rim;
    if (!rim) {
      if (!rimWatched(bot)) this.rimWhy = null;
      return;
    }
    const now = Date.now();
    // 29a (blazeRim.ts farRimKnobs.far): a far blaze that shot at the bot: its burst read as far as it is (RIM_FAR_RANGE).
    const range = rim.far ? RIM_FAR_RANGE : RIM_BLAZE_RANGE;
    watchRim(bot, now + RIM_WATCH_MS, range);
    this.rimWhy = rim.why;
    if (now - this.rimToldAt >= RIM_TOLD_MS) {
      this.rimToldAt = now;
      const p = bot.entity.position;
      (bot as unknown as { emit(event: string, what: string): void }).emit("blaze_rim", `at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}: ${rim.why}${rim.far ? ", it shot at the bot" : ""}: the guard looks for its fireballs within ${RIM_SHOT_RANGE} and its burst within ${range}`);
    }
  }

  /**
   * 29a (blazeRim.ts farRimKnobs.face, docs/phases/29a.md): the rim watch's far blaze (beyond 32, read because it shot at the bot)
   * out of the view, in the vanilla profile (farBlaze.ts perceivedOnly): the head turned toward it as a player turns toward what
   * hit him (aim.ts, eased, at most TURN_DEG_PER_TICK a tick), so its charge and its fireballs come into the view and the guard's
   * reads answer them (z29a: the head straight down on the tower's top 43 off, its shots not heard, 44 s with nothing seen). The
   * head free (headFree: no reaction, no fight, no walk, between programs or in mc.wait, the hand free); one turn at a time, in
   * 12m's turn's place (soundTurn: ended when the head is taken). Not a reaction: nothing is cut for it.
   */
  private faceRimBlaze(): void {
    const { bot } = this.host;
    const rim = this.rimBlaze;
    if (!farRimKnobs.face || !rim?.far || this.soundTurn || !perceivedOnly(bot)) return;
    const blaze = rim.blaze;
    if (!blaze.position || entityInView(bot, blaze) || !this.headFree()) return;
    const controller = new AbortController();
    const turn = { controller, id: blaze.id, name: "blaze", at: Date.now() };
    this.soundTurn = turn;
    const where = `a blaze ${Math.round(rim.distance)} blocks away that shot at the bot, the bot on its rim (its shots not heard)`;
    tellSoundTurn(bot, `turning toward ${where}`);
    void aimAt(bot, blaze.position.offset(0, (blaze.height ?? 1.8) / 2, 0), { perTick: TURN_DEG_PER_TICK, settle: 0, ease: true, signal: controller.signal })
      .catch(() => 0)
      .then(() => {
        if (this.soundTurn === turn) this.soundTurn = null;
        if (controller.signal.aborted) {
          tellSoundTurn(bot, `the turn toward ${where} cut: the head taken`);
          return;
        }
        tellSoundTurn(bot, `turned toward ${where} in ${Date.now() - turn.at} ms: ${bot.entities[blaze.id] && entityInView(bot, blaze) ? "in the view" : "not in the view"}`);
      });
  }

  private noteTrail(): void {
    // 11i: the points of a fall the fall reflex steers back into the water it was pushed out of are no way back.
    if (this.fall.steeringBack) return;
    const p = this.host.bot.entity.position;
    const now = Date.now();
    // A trail from another dimension leads nowhere here.
    const dimension = String(this.host.bot.game?.dimension ?? "");
    if (dimension !== this.trailDimension) {
      this.trail = [];
      // 6a: an arrival stands in the portal it came out of, and that one takes no player back before it has left it.
      if (this.trailDimension !== "") this.portalArrival = { at: now, seenIn: false };
      this.trailDimension = dimension;
    }
    // Over once the bot has been seen in the arrival portal and out of it again, or after a while: right after
    // the change of world the client may still hold the old position or no ground (server 4's walk test).
    if (this.portalArrival) {
      if (insidePortal(this.host.bot)) this.portalArrival.seenIn = true;
      else if (this.portalArrival.seenIn || now - this.portalArrival.at > PORTAL_ARRIVAL_MS) this.portalArrival = null;
    }
    let last: TrailPoint | undefined = this.trail[this.trail.length - 1];
    // A jump this far in a quarter second is a teleport or a respawn: the trail before it is no way back.
    if (last && Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) > TRAIL_JUMP) {
      this.trail = [];
      last = undefined;
    }
    if (!last || Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) >= 1) this.trail.push({ x: p.x, y: p.y, z: p.z, t: now, air: !headInWater(this.host.bot) });
    while (this.trail.length > TRAIL_POINTS || (this.trail.length > 0 && now - this.trail[0].t > TRAIL_MAX_AGE_MS)) this.trail.shift();
  }

  /**
   * The nearest hostile an unarmed bot runs from: not one in a standoff (a flight did not get away
   * from it and it stays where it was), unless it came closer since, is within STANDOFF_CLOSE, or hit
   * the bot (`hitBy`).
   */
  private fleeFromUnarmed(hostiles: EntityInfo[], hitBy: number | undefined): EntityInfo | undefined {
    const now = Date.now();
    for (const [id, s] of this.standoff) if (now >= s.until) this.standoff.delete(id);
    return hostiles.find((e) => {
      if (LEFT_TO_THE_PROGRAM.has(e.name)) return false;
      const s = this.standoff.get(e.id);
      if (!s || e.id === hitBy || e.distance <= STANDOFF_CLOSE || e.distance <= s.distance - STANDOFF_CLOSER) return true;
      return false;
    });
  }

  /** After a retreat the trail ends where the bot went back to, so the next one goes further back instead of undoing it. */
  private readonly rewind = (kept: TrailPoint[]): void => {
    this.trail = kept;
  };

  /**
   * 17e (caveFlight.ts): after a flight under the cave lock that `lock` held (a walk refused or no refuge but through the cave,
   * the bot got nowhere from `from`): up a pillar out of their reach where one goes up (7h's and 7s's answer where a flight
   * cannot move), else the stand where the bot is against the one plain striker near; what it did, or "" when it did nothing
   * (not held, caveFlightKnobs.stand off, no pillar and no single mob: the flight's end as before).
   * 19c (caveFlight.ts, the owner's word: no way out and hurt several times already, into a wall, not standing): with no pillar
   * and hurt CAVE_DIG_HITS times or more lately, into the rock and walled behind (digIntoWall) before the stand.
   */
  private async heldOutOfCave(ctx: ActionContext, lock: CaveLock, from: Vec3): Promise<string> {
    const { bot } = this.host;
    if ((!caveFlightKnobs.stand && !caveFlightKnobs.digIn) || !bot.entity || bot.health <= 0 || !heldByCaveLock(lock.refused(), bot.entity.position.distanceTo(from))) return "";
    const up = caveFlightKnobs.pillar ? await pillarOutOfReach(ctx, { near: FLEE_DISTANCE }) : { up: false, text: "" };
    if (up.up) return up.text;
    // The hurts: the falls of the health (breakOff.ts hurtsWithin) or the blows the server named (threats.ts), the more of them.
    const hits = Math.max(hurtsWithin(bot, CAVE_DIG_HITS_MS), recentHits(bot, CAVE_DIG_HITS_MS).length);
    if (caveFlightKnobs.digIn && caveDigInWanted(hits)) {
      // 22e5 (caveFlight.ts digInAway): the walk to the nook's mouth never toward a known hostile.
      const dug = await this.digIntoWall(ctx, hits, undefined, false, false, true, false, caveFlightKnobs.digInAway);
      if (dug) return [up.text, dug].filter(Boolean).join("; ");
    }
    // 22e2 (fleeAwayKnobs.plain, the owner's word of 2026-12-07: where the flight goes no further, the walls before the fight):
    // held with a striker near (no warden: its boom goes through walls) and the blocks carried, the no-way end (noWayEnd: the walls
    // where it stands and the hold, the fight with the shield up where they did not close) before 17e's stand. The drill's
    // `barefar` (fleeAway22e2.itest.ts): the stand at health 6 against two zombies, dead 3 of 3 on the line.
    const strikers = (): EntityInfo[] => nearbyEntities(bot, { kind: "hostile", maxDistance: SAFE_DISTANCE }).filter((e) => !NIGHT_FLYERS.has(e.name) && !NO_MELEE.has(e.name));
    const awayNear = fleeAwayKnobs.plain ? awayMobsOf(bot).filter((m) => !NO_MELEE.has(m.name) && Math.hypot(m.x - bot.entity.position.x, m.z - bot.entity.position.z) <= SAFE_DISTANCE) : [];
    if (awayNear.length > 0 && !awayNear.some((m) => m.name === "warden") && carriedWallBlocks(bot) >= BUNKER_BLOCKS) {
      const end = await noWayEnd(ctx, strikers, `no way on but into the open cave: ${awayWords(bot.entity.position, awayNear)}`, true);
      return [up.text, end].filter(Boolean).join("; ");
    }
    if (!caveFlightKnobs.stand) return up.text;
    const target = caveStandTarget(nearbyEntities(bot, { kind: "hostile", maxDistance: SAFE_DISTANCE }).filter((e) => !NIGHT_FLYERS.has(e.name)), (e) => plainStriker(bot, e));
    const stood = target ? await caveStand(ctx, target) : "";
    return [up.text, stood].filter(Boolean).join("; ");
  }

  /**
   * 19c (caveFlight.ts caveNookPlan): held in a cave and hurt `hits` times lately, into the rock (a cell shut on its three other
   * sides under a roof of rock, beside the bot or beside a cell it walks to in a few steps, dug with the quickest pickaxe carried:
   * endermanGroup.ts digNook), the mobs in its mouth fought there one at a time by the shield rule (caveStand), walled behind
   * (bunker: the mouth's two blocks, 18k's roof where the rock is not over it), then the low hold in the walls until healed
   * (holdLow); no rock for it (or the walk or the step in failed), the walls where the bot stands where they close (7h's). What it
   * did, "" for nothing.
   * 20a3 (caveFlight.ts shooterDig): `nookOnlyInSight`, the flight from shooters: no nook made and a shooter sees the bot, no walls
   * where it stands ("", the flight on). `onIfNot` (shooterDigMoves, that flight's dig-ins): a failed step into the nook dug tried
   * once more; not in a nook and no walls that close, "" (the flight on), not the flight ended beside the nook.
   * 19c4 (caveFlight.ts stillWalls, the measure's other arm): `wallsHere` false, not in a nook: no walls where it stands ("", the
   * flight on).
   * 20a4 and 20a5 (caveFlight.ts nookMiddle, nookMiddleAll): in the nook, before its walls, to its middle at a sneak; 20a4's in the
   * flight from shooters' dig-ins (`onIfNot`), 20a5's in every caller's.
   * 22e5 (caveFlight.ts digInAway): `awayWalk`, 19c's held flight: the walk to the nook's mouth by cells none of which leads toward
   * a known hostile (nookWalkPass); a nook whose way leads toward them is not taken, and no nook is the dig-in's end as before;
   * where the walls there fail to close only for the sides mobs hold (wallsHeldOnly, `awayFight`), 22e's fight at hand first.
   */
  private async digIntoWall(ctx: ActionContext, hits: number, headWords?: string, nookOnlyInSight = false, onIfNot = false, wallsHere = true, flightOn = false, awayWalk = false): Promise<string> {
    const { bot } = this.host;
    if (!wallBlock(bot)) return "";
    // 20a: the head of the words from the caller (a flight in full gear is no flight held out of a cave).
    const head = headWords ?? `no way out of the cave but through it and hurt ${hits} times in ${CAVE_DIG_HITS_MS / 1000} s`;
    const stand = headWords ? `the stand in its mouth` : undefined;
    // 22e (heldCell.ts nookBlows): with a striker at hand, no nook whose digs together take more than NOOK_BLOWS_MS (z22e: two
    // deepslate cells with a stone pickaxe, "did not finish within 4 s", six blows with the shield down).
    const slow = { ms: 0 };
    // 22e5 (caveFlight.ts digInAway): the nook the walk toward them would have taken, for the trace.
    const toward = { what: "" };
    const planNow = (): ReturnType<typeof caveNookPlan> => {
      const feet = bot.entity.position.floored();
      const mobs = nearbyEntities(bot, { kind: "hostile", maxDistance: ATTACKER_RANGE }).map((e) => e.position);
      const away = awayWalk ? awayMobsOf(bot) : [];
      const pass = nookWalkPass(bot.entity.position, away, awayWalk);
      const plan = caveNookPlan(nookLookupOf(bot), feet, mobs, (c) => nookDigMs(bot, c, true), pass);
      if (pass && !toward.what) {
        const plain = caveNookPlan(nookLookupOf(bot), feet, mobs, (c) => nookDigMs(bot, c, true));
        const s = plain?.plan.stand;
        if (plain && s && plain.steps > 0 && !(plan && plan.plan.stand.x === s.x && plan.plan.stand.y === s.y && plan.plan.stand.z === s.z)) toward.what = `the nook at (${s.x}, ${s.y}, ${s.z}), its mouth ${plain.steps} steps off at (${plain.from.x}, ${plain.from.y}, ${plain.from.z}), not taken: its way leads toward them (${awayWords(bot.entity.position, away)})`;
      }
      if (!plan) return null;
      const digs = plan.plan.digs.map((c) => nookDigMs(bot, c, true));
      if (nookUnderBlows(digs, mobsAtHand(bot).some((e) => plainStriker(bot, e)))) return plan;
      slow.ms = digs.reduce((a, b) => a + b, 0);
      return null;
    };
    const first = planNow();
    // For the trace (the runner keeps the "walls" lines): the plan, the walk, the digs, with their times.
    const t0 = Date.now();
    const note = (what: string): void => {
      const p = bot.entity?.position.floored();
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("walls", `dig in at ${p ? `(${p.x}, ${p.y}, ${p.z})` : "?"}, ${((Date.now() - t0) / 1000).toFixed(1)} s: ${what}`);
    };
    // 20a5: the trace line names its caller (the head of the words; the drills read it when a reaction is cut before its words).
    note(`${first ? `plan: ${first.plan.why} at (${first.plan.stand.x}, ${first.plan.stand.y}, ${first.plan.stand.z}), its mouth ${first.steps} steps off at (${first.from.x}, ${first.from.y}, ${first.from.z})${toward.what ? `; ${toward.what}` : ""}; hurt ${hits} times` : toward.what ? `plan: no nook: ${toward.what}; hurt ${hits} times` : slow.ms > 0 ? `plan: no nook: its digs take ${(slow.ms / 1000).toFixed(1)} s with a striker at hand (more than ${NOOK_BLOWS_MS / 1000} s); hurt ${hits} times` : `plan: no rock to dig into within ${CAVE_NOOK_WALK} steps; hurt ${hits} times`}; for: ${head}`);
    // The nook dug (its plan), for its mouth.
    const made: { plan: NookPlan | null } = { plan: null };
    // The walk to the nook's mouth and the digs are a deliberate stand (hurtStanding.ts): no cut for the blows meanwhile.
    let dug = !first
      ? ""
      : await standingOnPurpose(bot, "the dig into the wall", async () => {
          let nook: ReturnType<typeof caveNookPlan> = first;
          // To the nook's mouth first where it is a few steps off (the bot's own walking: no dig, no block), planned again from there.
          for (let walk = 0; nook && nook.steps > 0 && walk < 2; walk++) {
            const usual = bot.pathfinder.movements;
            bot.pathfinder.setMovements(flightMovements(usual));
            try {
              await runGoal(ctx, new goals.GoalBlock(nook.from.x, nook.from.y, nook.from.z), 1000 + nook.steps * 1000, "to the nook's mouth");
            } catch (error) {
              if (ctx.signal.aborted) throw error;
            } finally {
              bot.pathfinder.setMovements(usual);
              stopNavigation(bot);
            }
            nook = planNow();
            note(nook ? `walked: the mouth ${nook.steps} steps off now` : "walked: no nook now");
          }
          if (!nook || nook.steps > 0) return `the nook not made (its mouth ${first.steps} steps off at (${first.from.x}, ${first.from.y}, ${first.from.z}) not reached)`;
          const plan = nook.plan;
          made.plan = plan;
          return digNook(ctx, plan, true).catch((error: unknown) => {
            if (ctx.signal.aborted) throw error;
            return `the nook not made (${error instanceof Error ? error.message.slice(0, 140) : String(error)})`;
          });
        });
    if (dug) note(dug);
    // 20a3 (caveFlight.ts shooterDigMoves, the review: z19c-s3's ledge, the step 0.2 short under a zombie's blows, then the flight
    // on at 1.8): in the flight from shooters, the step into the nook dug once more (docs/phases/20a3.md).
    const nookDug = made.plan;
    if (onIfNot && nookDug && dug.includes("the step into it failed") && bot.entity && bot.health > 0) {
      const inside = await standingOnPurpose(bot, "the step into the nook", () => stepIntoNook(ctx, nookDug));
      if (inside) dug = `in a nook at (${nookDug.stand.x}, ${nookDug.stand.y}, ${nookDug.stand.z}): ${nookDug.why} (in at the second step)`;
      note(inside ? dug : "the step into it failed again");
    }
    const inNook = dug !== "" && !nookFailed(dug);
    if (!inNook) {
      // 20a3 (caveFlight.ts shooterDigSight): in the flight from shooters, no walls where a shooter sees the bot (13u's: walls in
      // its sight are its target); the flight on (docs/phases/20a3.md).
      const seen = nookOnlyInSight ? shooterSeeing(bot) : null;
      if (seen) {
        note(`no walls here: a ${seen.name} ${seen.distance} off sees the bot; the flight on`);
        return "";
      }
      // 19c4 (caveFlight.ts stillWalls off, the measure's other arm): the watch's dig-in with no walls where it stands.
      if (!wallsHere) {
        note("no walls here (the watch's walls off): the flight on");
        return "";
      }
      let walls = wallPlanOf(bot);
      // 22e5 (caveFlight.ts awayFight): the nook not taken for its way and the walls here held on more sides than they close with
      // (z19c-s3's junction: a zombie west and one south), 22e's way below as for walls that close, not the walls begun on them.
      const heldOnly = awayWalk && !!toward.what && wallsHeldOnly(walls);
      if (heldOnly) note(`the walls here held on ${walls.held} sides (${walls.why}): the shielded fight at hand first`);
      // 22e (heldCell.ts noWallsHeld, the owner's word: never walls with a mob in a cell, never standing without the shield): with a
      // cell held or a striker within WALLS_BEYOND, in a flight the flight on; elsewhere the shielded fight at hand first, then the
      // walls where they close with none held.
      if ((walls.canClose || heldOnly) && carriedWallBlocks(bot) >= BUNKER_BLOCKS) {
        const strikerAt = (): number | null => mobsAtHand(bot).filter((e) => plainStriker(bot, e)).reduce<number | null>((m, e) => (m === null || e.distance < m ? e.distance : m), null);
        const way = wallsHereWay({ held: walls.held, strikerAt: strikerAt(), inFlight: flightOn, beyond: WALLS_BEYOND });
        if (way === "flight") {
          note(`no walls here (${walls.held > 0 ? `${walls.held} cell${walls.held === 1 ? "" : "s"} held by a mob` : "a striker at hand"}): the flight on`);
          return "";
        }
        if (way === "fight") {
          const fought: string[] = [];
          while (fought.length < CAVE_MOUTH_FIGHTS && bot.entity && bot.health > 0) {
            const atHand = mobsAtHand(bot).find((e) => plainStriker(bot, e));
            if (!atHand) break;
            fought.push(await caveStand(ctx, atHand, "the walls held by a mob: the shielded fight at hand first"));
            note(`no walls with a mob in a cell: ${fought[fought.length - 1]}`);
          }
          walls = wallPlanOf(bot);
          const still = strikerAt();
          if (walls.held > 0 || (still !== null && still <= WALLS_BEYOND) || !bot.entity || bot.health <= 0) return `${head}: ${dug ? `${dug}; ` : ""}no walls with a mob in a cell: fought at hand with the shield: ${fought.join("; ") || "none came"}`;
          dug = `${dug ? `${dug}; ` : ""}fought at hand with the shield first: ${fought.join("; ")}`;
        }
      }
      if (!walls.canClose || carriedWallBlocks(bot) < BUNKER_BLOCKS) {
        // 20a3 (caveFlight.ts shooterDigMoves, the review): in the flight from shooters, not in the nook and no walls: the flight on.
        if (onIfNot && dug) {
          note(`not in the nook and no walls that close here (${walls.canClose ? "too few blocks" : "they cannot close"}): the flight on`);
          return "";
        }
        return dug ? `${head}: into the wall: ${dug}` : "";
      }
    }
    const walked = first && first.steps > 0 ? `${first.steps} steps to (${first.from.x}, ${first.from.y}, ${first.from.z}), ` : "";
    // In the nook the mobs come at the bot one at a time, through its mouth: the one in it (the walls' cell it holds) fought there
    // by the shield rule first (17e's stand: the shield up till its blow lands on it, then the sword), the next one so too, then
    // the walls. z19c-s3's place: the walls' block hits (8n) on a zombie in the mouth, its blows coming on: 7.9 to 0 in 3.4 s.
    const stands: string[] = [];
    const nearStriker = (): EntityInfo | undefined => mobsAtHand(bot).find((e) => plainStriker(bot, e));
    // 20a5: the fights at the mouth as a step of their own (again after the sneak to the middle, on a striker in the mouth's cell:
    // caveFlight.ts mouthAgain).
    const fightMouth = async (pick: () => EntityInfo | undefined = nearStriker): Promise<void> => {
      while (inNook && stands.length < CAVE_MOUTH_FIGHTS && bot.entity && bot.health > 0) {
        const atHand = pick();
        if (!atHand) break;
        stands.push(await caveStand(ctx, atHand, stand));
        note(`at its mouth: ${stands[stands.length - 1]}`);
      }
    };
    await fightMouth();
    // A kill's body lies in the mouth for its 20 ticks of dying, and the server keeps a block out of a cell a body is in (the walls
    // count the dead out: on the place three clicks refused at once after the third kill, the mouth left open): till it is gone.
    const nookMade = made.plan;
    if (inNook && nookMade) {
      const m = { x: nookMade.stand.x - nookMade.dx, y: nookMade.stand.y, z: nookMade.stand.z - nookMade.dz };
      const bodyIn = (): boolean => Object.values(bot.entities).some((e) => e !== bot.entity && !!e.position && keepsBlocksOut(e) && [0, 1].some((dy) => inCell(boxOf(e.position, e.width ?? 0.6, e.height ?? 1.8), m.x, m.y + dy, m.z)));
      // 20a5 (mouthAgain): a striker in the mouth's cell (the walls' cell it holds: bunker's "a zombie in it"), not one only at hand.
      const strikerInMouth = (): EntityInfo | undefined =>
        mobsAtHand(bot).find((e) => {
          const body = bot.entities[e.id];
          return !!body?.position && plainStriker(bot, e) && [0, 1].some((dy) => inCell(boxOf(body.position, body.width ?? 0.6, body.height ?? 1.8), m.x, m.y + dy, m.z));
        });
      if (bodyIn()) await waitFor(ctx, () => !bodyIn(), CAVE_MOUTH_CLEAR_MS, 50);
      // 20a4 (caveFlight.ts nookMiddle): in the flight from shooters' dig-ins, to the nook's middle at a sneak before its walls (the
      // step in ends against its back, 0.2 off the middle by a hair; bunker's walk to the middle from there slid the body over the
      // mouth's edge: the probe at the far end, x .3 of the nook's cell, the mouth's clicks refused "where the bot's own body is").
      // 20a5 (caveFlight.ts nookMiddleAll, the owner's 162): in every caller's nook so (19c's held flight, the group read's flight,
      // the plain flee's, 20a's after a flight that got nowhere and after the cut), not in bunker for all walls (docs/phases/20a5.md).
      const toMiddle = async (): Promise<boolean> => {
        if (!bot.entity || bot.health <= 0 || !offNookMiddle(bot.entity.position, nookMade.stand, onIfNot)) return false;
        const was = offCellMiddle(bot.entity.position, nookMade.stand);
        const now = await standingOnPurpose(bot, "the step to the nook's middle", () => toNookMiddle(ctx, nookMade.stand));
        note(`to the nook's middle at a sneak before the walls: ${was.toFixed(2)} off it, then ${now.toFixed(2)}`);
        return true;
      };
      // 20a5 (caveFlight.ts mouthAgain; the drill's `nook` flee 8: the cave's third zombie into the mouth during the sneak, the
      // walls held on it, dead): a striker come into the mouth's cell meanwhile fought there as the ones before, then the walls;
      // one only at hand, the walls first (flightWay20a's `stand` 2: three fought at 4.3 that the walls would have kept out, dead).
      if ((await toMiddle()) && mouthAgainWanted(stands.length, !!strikerInMouth())) {
        await fightMouth(strikerInMouth);
        if (bodyIn()) await waitFor(ctx, () => !bodyIn(), CAVE_MOUTH_CLEAR_MS, 50);
        await toMiddle();
      }
    }
    const into = inNook ? `into the wall: ${walked}${dug}${stands.length ? `; at its mouth: ${stands.join("; ")}` : ""}, walled behind` : dug ? `into the wall: ${dug}; the walls where it stands` : "no rock to dig into near: the walls where it stands";
    const built = await bunker(ctx, { wallsFirst: true });
    const said = `${head}: ${into}: ${built}`;
    if (!bot.entity || !sealedAround(bot) || bot.health - poisonToCome(bot) >= HEALED_AT) return said;
    return `${said}; ${await holdLow(ctx, bot.entity.position.floored(), { walls: true })}`;
  }

  /**
   * 20a (flightWay.ts flightDigWanted): after a flight from `from` that got nowhere or was hit on the way, a mob that strikes still
   * near, in the overworld below ground (gatherFood.ts undergroundAt): into the wall (digIntoWall: 19c's nook, else the walls where
   * they close), in full gear too.
   * What it did, "" for nothing (the knob off, not wanted, no blocks, no nook and no walls).
   */
  private async digInAfterFlight(ctx: ActionContext, from: Vec3): Promise<string> {
    const { bot } = this.host;
    if (!flightWayKnobs.dig || !bot.entity || bot.health <= 0) return "";
    const hits = Math.max(hurtsWithin(bot, CAVE_DIG_HITS_MS), recentHits(bot, CAVE_DIG_HITS_MS).length);
    const moved = bot.entity.position.distanceTo(from);
    const strikerNear = nearbyEntities(bot, { kind: "hostile", maxDistance: DIG_NEAR }).some((e) => plainStriker(bot, e));
    if (!flightDigWanted({ overworld: normalizeDimension(bot.game?.dimension) === "overworld", below: undergroundAt(bot), strikerNear, moved, hits, least: CAVE_DIG_HITS })) return "";
    const why = moved < 2 ? `the flight got ${Math.round(moved * 10) / 10} blocks` : `hurt ${hits} times in ${CAVE_DIG_HITS_MS / 1000} s`;
    return this.digIntoWall(ctx, hits, `${why} with a mob that strikes still near, below ground`);
  }

  /** The trail as it was before the flight started, if the bot is underground; null on open ground. */
  private retreatTrail(): TrailPoint[] | null {
    return underRoof(this.host.bot) ? this.trail.slice() : null;
  }

  /**
   * 10m (zombieWave.ts): the zombies near the bot noted each tick, in sight or at hand (sealed in: none), for the wave read
   * in the group read (dangerNow). A baby (it outruns a flight) is none of a wave.
   */
  private noteWave(): void {
    const { bot } = this.host;
    if (sealedIn(bot)) return;
    // 12m: the zombies the bot knows of (mobKnown.ts), not those behind the rock.
    const near = knownHostiles(bot, WAVE_NEAR).filter((e) => WAVE_KINDS.has(e.name));
    if (near.length === 0) {
      this.waves.note(Date.now(), []);
      return;
    }
    this.waves.note(
      Date.now(),
      near.map((e) => {
        const entity = bot.entities[e.id];
        const seen = !!entity && (entityInReach(bot, entity).ok || inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
        return { id: e.id, name: e.name, position: e.position, distance: e.distance, seen, fast: !!entity && fastStriker(entity) };
      })
    );
  }

  /**
   * 10m, the owner's word (zombieWave.ts): the wave's size for the group read, when the bot is out of full gear (6p's care:
   * under 18 with the shield's 5) and under a roof (below ground: a cave's mouth, its stair, a dungeon; the surface's
   * night keeps 6p's own care); else 0.
   */
  private waveNow(): number {
    const { bot } = this.host;
    if (cautionOf(bot).armour === "full" || !underRoof(bot)) return 0;
    return this.waves.read(Date.now())?.count ?? 0;
  }

  private async tick(): Promise<void> {
    const { bot } = this.host;
    // 9u: the mark for the flight after a cut holds only for the reaction the tick that set it starts (react takes it).
    this.cutFlightNext = null;
    if (!bot.entity || bot.health <= 0) return;
    // gap1 (handOver.ts): a shield a defend's fight left up for the reaction after it is lowered when this tick started none and
    // the hand-over's hold is over (dropKeptShield).
    if (shieldKeptFor(bot)) queueMicrotask(() => this.dropKeptShield());
    this.noteTrail();
    // pvp1 (playerFoe.ts): a real player's hit struck back once; nothing for a bot the watch is off for, and nothing for a mob.
    this.strikeBack();
    // 22e part two (fightOn.ts): a melee fight under way marked (a melee reaction, or the program's fight), for fleeAt's fight on.
    if ((this.current && MELEE_FIGHTS.has(this.current.name)) || this.host.activity.fighting) markFight(bot);
    // 25b (magmaFight.ts magmaFightKnobs.sneak): the defend's or the cube fight's sneak while it stands on the magma.
    this.fightSneakNow();
    // 20c (farBlaze.ts `known`): the blazes whose fireballs come at the bot now, before the tick's sight (mobKnown.ts "shot").
    noteBlazeShots(bot);
    // 12m (mobKnown.ts): the mobs in view now remembered as seen (KEPT_MS), for the triggers below; a turn toward a sound
    // under way ended when the head is no longer free for it.
    noteSight(bot);
    // 17f (ceilingGold.ts): a ghast in view, or its shot at the bot, remembered for the gold search's 60 s (the owner's word).
    noteGhastSeen(bot, Date.now(), lastGhastShot(bot)?.t);
    if (this.soundTurn && !this.headFree()) this.endSoundTurn();
    // 20c4 (shotSight.ts): a ghast's or the dragon's shot heard out of the view, turned to (the head free of a reaction and a walk).
    this.turnToBigShot();
    this.noteWave();
    // 11y (blazeRim.ts): a blaze in sight with the bot where its fireball's open hit carries it over a deadly edge: the guard
    // looks farther for its fireballs and its burst while that holds (shield.ts watchRim), whatever runs.
    this.noteRimBlaze();
    // 29a (blazeRim.ts farRimKnobs.face): the rim watch's far blaze out of the view turned to (the head free).
    this.faceRimBlaze();
    // 11h (version workaround, dragonSight.ts): the dragon's first look at the bot, read from its phases whatever runs.
    noteDragonSight(bot);
    // 11r (dragonCharge.ts): the dragon's scans and charges, and the bot's feet in them, whatever runs.
    noteCharge(bot);
    // A fall being broken has the bot until the water is back in the bucket.
    if (this.fall.active) return;
    // 11o (z11b-s4, boatDrop.ts strandedOnBoat): held on a boat's top (physics off) with no boat call under way to end it:
    // nothing the body does moves it until the boat under the feet is broken.
    const stranded = strandedOnBoat(bot);
    // lavaedge1 (tobycm1 run 40, lavaHurts.ts): a lava hurt of the server's that no lava reaction answers is the lava's too,
    // whatever the body reads (escape_lava then, as for the body in lava).
    const lava = inLava(bot) || this.lavaHurtUnanswered();
    // 7e: earlier as the health falls (lowWater.ts): at 4 or less once a second's air is lost, a drowning tick takes 2.
    const drowning = headInWater(bot) && airRunningOut(bot, drowningAtFor(bot.health, DROWNING_AT_OXYGEN));
    const walled = headInWall(bot);
    // head2: off the boat's top, a free_head that failed on one is forgotten.
    if (!stranded) this.headKeptOnBoat = false;
    // 7i: the watchdog: drowning or in-wall hurts that no reaction answers (the eyes misread, airHurts.ts).
    const airHurt = this.airHurtUnanswered(drowning, walled);
    // Held under by a bubble column over magma (8h: at once, not after a second): it gives air, but pulls the bot onto the magma.
    const pulledDown = !drowning && (pulledDownMs(bot) ?? -1) >= PULLED_DOWN_MS;
    // 5w: a fire inside the blaze cage is the cage's skill's to put out (it punches out every fire in its room).
    // chk3c (cagePhase.ts cageFireKnobs.own): under the build's phase anywhere for a moment from the fire's first tick (the
    // skill's fend punches it out, its shots and walks cut for it); still there after it, out_of_fire as before.
    const caged = cagePhase(bot);
    const inFireNow = !lava && inFire(bot);
    if (!inFireNow) this.fireSince = 0;
    else if (!this.fireSince) this.fireSince = Date.now();
    const fire = inFireNow && !fireIsTheCages(caged, !!caged && insideCage(bot, caged), Date.now() - this.fireSince);
    // 16n (z16e-s6, hurtingBlock.ts): a block that hurts the body where it is (powder snow freezing it, a cactus, a sweet berry
    // bush, a wither rose, a dripstone tip fallen onto), read each tick (its watch of the time in powder snow with it).
    const hurtRead = hurtingBlockNow(bot);
    const quietHurt = this.hurtingQuiet && hurtRead && this.hurtingQuiet.block === hurtRead.block && Date.now() < this.hurtingQuiet.until;
    const hurting = !lava && !fire && !quietHurt ? hurtRead : null;
    this.hurtingNow = hurting;
    // flow1 (tobyclara1 run 21, lavaComing.ts): lava that has just appeared and runs toward a cell of the body: a step back
    // from it before it is there (not while in lava or fire: their own reactions; not after a step that found no stand).
    const coming = !lava && !fire && Date.now() >= this.comingQuietUntil ? lavaComingNow(bot) : null;
    // 20e (webCut.ts, cobwebKnobs.cutOut; the owner's word after z20a-s1): the box in a cobweb with a sword carried: cut out of
    // it at once, before any reaction but those that save the bot from lava, fire, air, a wall at the head, magma or a hurting block;
    // with a mob that strikes at hand the fight where it stands first (cobwebKnobs.handFirst: null meanwhile).
    // nest1: a cut that goes before the fight because it is short does not break off the breaking of a spawner (webSpawner20e: each bite
    // threw the bot into the next web, and five jobs in a row were cut short 3.7 to 1.8 from the spawner; the line's job went on and broke it).
    const webbed = cobwebKnobs.cutOut && !lava && !fire ? webCutWanted(bot, Date.now(), this.current?.name === "break_spawner") : null;
    // 20e2 (webCut.ts leave_web, cobwebKnobs.walkOut; the owner's word on 20e's questions): in a cobweb with no sword or shears:
    // out of it on foot at once, or once a walk under way is stuck in it; the hand only where the walk gets nowhere. Read every
    // tick (its watch of a walk's way), with the same place as the cut's.
    const webLeave = !lava && !fire ? webLeaveWanted(bot) : null;
    const breath = !lava && !fire ? breathCloudAround(bot) : null;
    const fireball = !lava && !fire ? fireballComing(bot) : null;
    // 7n (z1t-s4): a ghast's shot coming with the floor under the feet one layer its burst takes over a deadly drop (blastFloor.ts).
    const blast = !lava && !fire && !drowning && !walled ? blastThreat(bot) : null;
    // span1 (ghastBridge.ts, the owner's two words of 2026-12-12): on a lava bridge one block wide, a ghast known within 16 faced
    // and its fireballs hit back (spanFace); a fireball of one farther off hit back only where no stand off its line is reached
    // before it (spanShot). Neither with a mob at hand or in a fight (those answers first), nor walled in.
    const spanAt = !lava && !fire && !drowning && !walled && !this.host.activity.fighting && !knownHostiles(bot, DEFEND_RANGE).some((e) => !NO_MELEE.has(e.name));
    const spanFace = spanAt ? spanGhastNow(bot) : null;
    const spanShot = spanAt && !spanFace ? spanShotNoWay(bot) : null;
    const reach = !lava && !fire ? dragonReachAround(bot) : null;
    // 6a, the owner's rule: no way into the Nether without the full set; a portal takes a player who
    // stands in it 4 s, so out of it before (a walk or a push into one, not only mc.enterPortal).
    const portal = !lava && !fire && !this.portalArrival ? portalWithoutKit(bot) : null;
    // 13h, the owner's "Portal refused" (netherExit.ts): in the End run no way out of the Nether while its work is open and
    // the kit and food are fine: a push or a walk into a portal there is stepped out of as 6a's (the arrival's portal not).
    const portalOut = !lava && !fire && !portal && !this.portalArrival ? portalOutRefused(bot) : null;
    // 7v (headGear.ts): the golden helmet on in a portal on the way in, the head by the world at once after a change of world.
    if (!lava && !fire && !portal) watchHead(bot, { context: () => this.host.context(new AbortController().signal), hand: (this.handLock ??= this.host.context(new AbortController().signal).hand), towardNether: !this.portalArrival, report: (text) => this.host.addEvent("head", text) });
    // 6a: a meal under way when a mob hits the bot (or one is at hand) is ended, and this tick goes on to
    // the fight reflexes (r1 R187: health 16 to 0 in the last 14 s of a digDown with a zombie behind,
    // a meal begun and never eaten, and no reflex).
    // 6j, the owner's word (creeper.ts): a creeper fusing within its reach is met before anything but what
    // saves a life (lava, air, fire, a wall at the head, the dragon's): out of it by a sprint where that is in
    // time, else the shield up facing it until the blast; whatever reaction or program had the bot gives way.
    const fuse = creeperKnobs.meet && !lava && !drowning && !walled && !fire && !this.fall.active && !stranded ? fuseToMeet(bot) : null;
    if (fuse && !this.preempting && this.current?.name !== "creeper_blast" && !(this.current && LIFE_SAVING.has(this.current.name))) {
      const trail = this.retreatTrail();
      // 7l: the next creeper fusing met in the same reaction, then away from those still about (creeper.ts).
      // 15i, the owner's word: in the full kit the shield and the blast, no run and no way out of their area after (`stand`).
      const stand = kitMeetsCreepers(fullKit(careGearOf(bot)));
      return this.preempt("creeper_blast", fuse.why, fuse.msLeft + MEET_MS, (ctx) => meetCreeper(ctx, fuse.id, { flee: (c) => flee(c, trail, this.rewind), away: (c) => flee(c, trail, this.rewind), stand }));
    }
    // 11r, the owner's word (2026-11-27; dragonCharge.ts): the dragon charging the bot, or the end of its sitting scan that
    // will (g3few8-2: its wings threw the bot 120 blocks off the island): a hole 2 deep in the end stone at once, whatever
    // reaction or program had the bot, but for the air, lava, fire, a wall at the head and the reach on the portal (a
    // charge is at a bot beyond its scan's 20, so never in that reach); the breath's walk and a fireball's dodge give way.
    const charge = !lava && !drowning && !walled && !fire && !reach && !portal ? chargeThreat(bot) : null;
    if (charge && !this.preempting && chargeTakesOver(this.current?.name ?? null)) {
      // 11r (g3few8-3, the owner's word): up high (a tower, a pillar) off it with the water bucket, else the shield up
      // (leave_height); on the ground the hole or the cover (charge_hole).
      const high = charge.high;
      return this.preempt(high ? "leave_height" : "charge_hole", charge.why, high ? LEAVE_REACTION_MS : CHARGE_REACTION_MS, (ctx) => meetCharge(ctx, charge));
    }
    if (this.acting && this.meal && !this.current && this.mealCut(this.meal.since)) {
      const why = this.mealCut(this.meal.since) as string;
      this.meal.controller.abort(why);
      this.meal = null;
      this.acting = false;
      this.quietUntil = 0;
      this.host.addEvent("eat", `the meal stopped: ${why}`);
    }
    if (this.acting) {
      // 11o: a reaction that needs the body to move gives way to boat_top while the bot is held on a boat's top (free_head's
      // digging does not: it frees the head in place).
      if (stranded && this.current && this.current.name !== "boat_top" && this.current.name !== "free_head") this.current.controller.abort(strandedWhy(bot));
      // Air, lava, fire, the dragon's reach and its breath come first: a fight or a flight that holds the bot under water would drown it.
      // A magma floor too (5l: the first 5l n3 run's flight stood 11 s on magma, a hit each half second,
      // "discovered the floor was lava"; the off_magma reflex waits for no reaction).
      // Not a flight's (5r: it crosses magma on its way, a hurt a second; off_magma cut 2 of 8 flights in
      // the arena's medium level and the group caught up).
      // Nor the cube fight's (5x): its steps keep off magma themselves, and a cut leaves the cubes on the bot.
      // 25b (magmaFight.ts magmaFightKnobs.fightOn, the owner's word: magma is a normal block for a fight): nor the defend's, but at
      // low health (fleeAt, the mark that cuts a fight under way below: heal before fight, 21b and 22e).
      const magma = !lava && onMagma(bot) && this.host.msSinceDamage() < 1500 && !RUNNING.has(this.current?.name ?? "") && this.current?.name !== "fight_cubes" && !magmaCutSpares(this.current?.name, bot.health <= fleeAt(bot));
      // 25b: off_magma's walk gives way to a fight at hand on the magma (a blow, a medium or big cube near): the fight next.
      const magmaFight = magmaFightKnobs.fightOn && !lava && this.current?.name === "off_magma" ? this.magmaFightNow() : null;
      if (magmaFight && this.current && this.magmaFightHeld(magmaFight)) this.current.controller.abort(`a fight on the magma: ${magmaFight}`);
      // 16n (z16e-s6): a hurting block cuts what is under way as the magma does (not a flight: it runs on through), the way out
      // next.
      const hurtingCuts = !!hurting && !RUNNING.has(this.current?.name ?? "");
      // flow1: lava running toward the body cuts what is under way as a hurting block does (a flight runs on), the step next.
      const comingCuts = !!coming && !RUNNING.has(this.current?.name ?? "");
      // 7i: the watchdog's hurts cut what is under way as the air does (LIFE_SAVING reactions are let run).
      if (airHurt && this.current && !LIFE_SAVING.has(this.current.name)) this.current.controller.abort(airHurt.why);
      // 10e, the owner's word (z9x-s6): the walls among many blazes go on through a fire at the feet, punched out once they
      // stand (wallFire.ts); lava, the air and the rest cut them as ever.
      // 28b part 2 (wallFire.ts flightFireKnobs, the owner's word): nor a flight's walls under way: punched out from inside them.
      const fireCuts = fire && fireCutsReaction(this.current?.name, this.wallsThroughFire) && !fireKeepsFlightWalls(RUNNING.has(this.current?.name ?? ""), wallsGoingUpOf(bot));
      // 11c (z10u-s7: 1.1 s in the lava under out_of_fire's walk, no escape_lava): the lava cuts the way out of a fire too,
      // escape_lava next (the owner's word, 10x: in lava a pearl at once); off_magma ends itself in the lava (its walk's stale).
      // flow1: and the step back from lava running in (lavaComing.ts), when the lava was there first.
      const lavaCutsFire = lava && (this.current?.name === "out_of_fire" || this.current?.name === "step_from_lava");
      // 13z (z13j-s1): a quiet chore under a ghast's shot that a meal gives way to (choreUnderGhast).
      // 20c4 (shotSight.ts shotSightKnobs.turnBeside): or under a ghast's shot heard whose fireball the chore keeps from the view
      // (choreUnderHeardGhast), where the line gave way to it seen.
      const seenGhast = this.current && QUIET_CHORES.has(this.current.name) ? this.choreUnderGhast(blast) : null;
      const heardGhast = this.current && QUIET_CHORES.has(this.current.name) && !seenGhast ? this.choreUnderHeardGhast() : null;
      const choreGhast = seenGhast ?? heardGhast?.why ?? null;
      // 16k (wardenFlight.ts, the owner's "Yes, block them"): a chore that cooks, digs, builds or crafts (WARDEN_CHORES) under way
      // with a warden known within 30: cut, its answers next (the quiet way, the flight), the chore once it is away.
      const wardenHold = this.current && WARDEN_CHORES.has(this.current.name) ? this.wardenHolds(this.current.name) : null;
      // 26a (creaking.ts, docs/phases/26a.md): what is under way (a chore, a fight at another mob, a flight) with a creaking bound to
      // its heart after the bot: cut, face_creaking next (z26e: its every hit came while the bot looked away from it).
      const creakingCut = this.current && this.current.name !== "face_creaking" && !LIFE_SAVING.has(this.current.name) ? this.creakingNow() : null;
      // old5 (netherExit.ts portalOutKnobs): a nether portal in the Nether whose way out is refused cuts what is under way as 6a's does.
      const portalOutCut = !!portalOut && portalOutKnobs.cut;
      if ((lava || drowning || walled || fireCuts || reach || breath || fireball || magma || hurtingCuts || comingCuts || portal || portalOutCut) && this.current && (!LIFE_SAVING.has(this.current.name) || lavaCutsFire)) {
        this.current.controller.abort(lava ? "in lava" : walled ? walled : fireCuts ? FIRE_CUT_WHY : magma ? "standing on magma" : hurtingCuts && hurting ? hurting.why : comingCuts && coming ? coming.why : reach ? "in the dragon's reach" : breath ? "in the dragon's breath" : fireball ? "a dragon fireball coming" : portal ? "in a nether portal without the full set" : portalOutCut ? "in a nether portal in the Nether with its work open" : "running out of air");
      } else if ((webbed || webLeave) && this.current && this.current.name !== "cut_web" && this.current.name !== "leave_web" && this.current.name !== "creeper_blast" && !LIFE_SAVING.has(this.current.name)) {
        // 20e: whatever else runs (the flights included; a fight once none strikes at hand) gives way at once; cut_web next tick.
        // 20e2: as for leave_web (a reaction that walks the box out of the web on its own is left: webLeaveWanted).
        this.choreCutNow = true;
        this.current.controller.abort((webbed ?? webLeave) as string);
      } else if (blast && this.current && HOLDS_IN_PLACE.has(this.current.name) && this.current.name !== "dig_in" && this.current.name !== "sleep" && !sealedAround(bot)) {
        // 7n: what holds the bot on a floor a ghast's burst takes gives way to firm_ground (blastFloor.ts).
        this.current.controller.abort(`firm_ground: ${blast.why}`);
      } else if (this.current && (spanFace || spanShot) && (SPAN_CUTS.has(this.current.name) || QUIET_CHORES.has(this.current.name)) && !sealedIn(bot)) {
        // span1: on the span the ghast's dodges, the guard and the quiet chores give way at once to face_ghast or the hit back.
        this.choreCutNow = true;
        this.current.controller.abort(`given way: ${(spanFace ?? spanShot)!.why}`);
      } else if (this.current && choreGhast) {
        // 13z: given way at once (no quiet half second): firm_ground, or the step from the shot, at the next tick.
        this.choreCutNow = true;
        // 20c4: a shot heard given way to is turned to (again) once the head is free: the chore's own looks may have taken it off
        // the shot before its fireball was seen (ghastPier13z's pier: early_gear fetching its table at the turn's tick).
        if (heardGhast) this.bigShotTurnedTo = Math.min(this.bigShotTurnedTo, heardGhast.t - 1);
        this.current.controller.abort(`given way: ${choreGhast}`);
      } else if (this.current && wardenHold) {
        this.choreCutNow = true;
        this.current.controller.abort(wardenHold);
      } else if (this.current && creakingCut) {
        this.choreCutNow = true;
        this.current.controller.abort(`${creakingCut.why}: faced first`);
      } else if (this.current && QUIET_CHORES.has(this.current.name) && bot.entity && this.choreCutOf(this.current.name)) {
        // 8c (the 7y merge check's neutrals7o golem: 20 to 0 while 7p's spare pickaxe was made): a quiet chore gives
        // way at once to a hurt or a mob at hand, the flight or the fight next (gearDanger.ts choreCut).
        this.choreCutNow = true;
        this.current.controller.abort(`given way: ${this.choreCutOf(this.current.name)}`);
      } else if (this.current && FIGHTS.has(this.current.name) && bot.health <= fleeAt(bot) && !this.focusHeldNow()) {
        // A fight that is being lost (a blaze sets the bot on fire faster than it heals): the flight takes over.
        // 15f2 (witherPair.ts pairFocusKnobs): not the focus tactic's first fight while the pair's read holds.
        this.current.controller.abort(`health ${Math.round(bot.health)}/20`);
      } else if (this.current?.name === "flee_group" && this.shooterFlight && bot.health - poisonToCome(bot) <= Math.max(LOW_DIG_IN_AT, shooterKnobs.wallsAt)) {
        // 8v (z5e-s5: the flight from two skeletons began at 7.5 and ran on 17 s at 6.3 to 0.5 under their arrows): a
        // flight from walking shooters (runFromShooters) that falls to the critical health gives way to the walls (the
        // owner's word: placed, not dug), else to the night's low dig-in where it applies, as they come before that
        // flight at its start (7j/7r); the triggers are the tick's own.
        const sealed = sealedIn(bot);
        const hostilesNow = sealed ? [] : nearbyEntities(bot, { kind: "hostile", maxDistance: FLEE_DISTANCE });
        // 12m: the flight's own skeletons (a reaction under way), read as before (mobKnown.ts not asked).
        const walls = this.shooterAnswerNow(hostilesNow, undefined, undefined, true)?.answer === "walls";
        // 22e10 (heldCell.ts shooterCellKnobs.keepWalls; docs/phases/22e10.md): not when the flight's own walls at its no-way end
        // are going up or held (wallsUp): the review's rep 3 cut them 2.6 s in, and the shooters' walls began anew from nothing.
        const why = walls ? (noWayWallsKept(wallsUp.has(bot)) ? null : "the walls") : this.lowDigInNow(cautionOf(bot), sealed, hostilesNow);
        if (why) {
          // The walls or the hole at the next tick, with no quiet half second (react's finally).
          this.choreCutNow = true;
          this.current.controller.abort(walls ? `critical health: the walls first` : `the low dig-in first: ${why}`);
        }
      } else if (this.current && HOLDS_IN_PLACE.has(this.current.name) && !(this.current.name === "break_off" && sealedAround(bot)) && !(this.current.name === "dig_in" && this.lowDigIn)) {
        // 5r, the owner's direction: a dangerous group near is run from at once; a fight, a guard, cover
        // or walls going up do not hold the bot there (walls already round it stay).
        // old3 (crowdCut.ts crowdCutKnobs.wide, docs/phases/old3.md): while the defend runs, the crowd at hand counted with 10m3's
        // knockback block (the one its blow has just put beyond 3 is of the crowd).
        const danger = this.dangerNow(undefined, undefined, false, crowdCutWide(this.current.name));
        // 10u: an enderman group (two or more angry ones known near) cuts what holds the bot for the nook (the next tick's).
        // 12l: only when the group's answer is the nook (endermanGroup.ts endermanGroupAnswer: no gear or above the count, and
        // the time to dig it); the fight's answer leaves the defend reflex at them (z11i-s5: cut for the nook the whole 9 s).
        const nookCut = this.nookNow(false);
        // 15i (z15i-s11): a warden known within WARDEN_RANGE cuts what holds the bot (its flight at the next tick). 16f
        // (deepDark.ts, the quiet way): one known within QUIET_CLEAR that does not attack yet too (the quiet way next).
        // 16f (deepDarkKnobs.boom): one that attacks within its sonic boom's reach too (the flight out of it next).
        // 16k (wardenFlight.ts): one that attacks in its sonic boom's reach too (the flight out of it next), not soon after one
        // that found no way out of it.
        const wardenNear = sealedIn(bot) ? undefined : (knownHostiles(bot, deepDarkKnobs.quiet ? QUIET_KNOWN : deepDarkKnobs.boom ? BOOM_CLEAR : WARDEN_RANGE).find((e) => neverFought(e.name) && (e.distance <= WARDEN_RANGE || (deepDarkKnobs.boom && e.distance < BOOM_CLEAR - 1 && attacksNow(bot, bot.entities[e.id])) || (deepDarkKnobs.quiet && boxAway(e.position, bot.entity.position) < quietStartsWithin() && !attacksNow(bot, bot.entities[e.id])))) ?? (Date.now() >= this.wardenAgain ? wardenInBoomReach(bot) : undefined));
        // 16f (deepDark.ts): a sculk shrieker's warning with the bot in the shriekers' reach cuts a fight, the cook or a chore there.
        const warned = deepDarkKnobs.warned && freshWarning(bot) > 0 && SHRIEKER_KEPT_OUT.has(this.current.name) && inWarnedReach(bot, bot.entity.position) && !wardenKnown(bot);
        // Not while no flight may start (5x: within 10 s of one that found no way out, the defend reflex
        // at the one at hand was cut for the flight, started again, cut again, every tick, in the drill
        // withers-closed, and the bot fought none of the five).
        if (wardenNear) {
          this.choreCutNow = true;
          this.current.controller.abort(`${wardenNear.name} ${wardenNear.distance} blocks away: never fought`);
        } else if (nookCut) {
          this.choreCutNow = true;
          this.current.controller.abort(`an enderman group: ${nookCut.why}`);
        } else if (warned) {
          this.choreCutNow = true;
          this.current.controller.abort("a sculk shrieker warned: out of the shriekers' reach first");
        } else if (danger.flee && Date.now() >= this.fleeQuietUntil && !sealedAround(bot) && !this.shooterWallsKept()) {
          // gap1 (gapKnobs.lowWalls; tobycm1 run 17): not the critical walls from skeletons (8v: "not a run under their arrows"):
          // cut for the group twice within 0.3 s at health 1.5, begun again by the next tick each time, no block set.
          // old3 (crowdCut.ts, docs/phases/old3.md): a cut for a crowd at hand carried into the next tick, at once (no quiet half
          // second in which the blows' knockback scatters the crowd beyond 3 again), its flight on this read.
          if (crowdCutCarried(danger)) {
            this.choreCutNow = true;
            this.crowdCutAt = Date.now();
            this.crowdCutRead = danger;
          }
          this.current.controller.abort(`a dangerous group near: ${dangerText(danger)}`);
        }
        // chk3 (crowdFirst.ts): a guard under way gives way to the crowd's break-off once it holds (its walls at the next tick).
        else if (this.current.name === "guard" && guardGivesWay(this.crowdBreakOffNow(knownHostiles(bot, FLEE_DISTANCE), sealedIn(bot)) !== null)) {
          this.choreCutNow = true;
          this.current.controller.abort("health falling fast among shooters: the walls first");
        }
        // pig1 (piglinPair.ts guardGivesWayTo): a guard under way gives way to a piglin with a sword at hand (the defend next).
        else if (this.current.name === "guard" && this.swordPiglinAtHand() !== null) {
          this.choreCutNow = true;
          this.current.controller.abort(`${this.swordPiglinAtHand()}: fought, not guarded beside`);
        }
        // 17a (pillagers.ts pairFlight): two or more pillagers that see the bot, no armour and no shield: their flight next.
        else if (Date.now() >= this.fleeQuietUntil && !sealedIn(bot) && !sealedAround(bot) && this.pillagerPairNow(knownHostiles(bot, FLEE_DISTANCE)) !== null) {
          this.choreCutNow = true;
          this.current.controller.abort("pillagers see the bot, no armour and no shield: away out of their sight");
        } else if (this.current.name === "break_spawner" && spawnerWalkCut(bot, this.atHandCount()) !== null) {
          // 20e (spawners.ts spawnerKnobs.walkGivesWay, z20a-s1: 14 bites on the walk through the webs): the walk to it gives way
          // to a blow, a second mob at hand or about it; the fight or the flight next, the job again once quiet.
          this.choreCutNow = true;
          this.current.controller.abort(`the walk to the spawner gives way: ${spawnerWalkCut(bot, this.atHandCount())}`);
        } else if (!sealedIn(bot) && !sealedAround(bot) && (this.current.name === "break_spawner" || this.atHandCount() === 0) && leaveNestWanted(bot)) {
          // nest1 (nest.ts): in the reach of a nest of cave spider spawners with none at hand: out of it, whatever is under way; the
          // way to one of them (the second one come in sight on it) at once.
          this.choreCutNow = true;
          this.current.controller.abort(`a nest of spawners: ${leaveNestWanted(bot)!.why}`);
        } else if (this.current.name !== "break_spawner" && !sealedIn(bot) && !sealedAround(bot) && !(pickaxeFightKnobs.stand && pickaxeFightKnobs.spawnerHold && this.pickStanding && this.atHandCount() > 0)) {
          // 8g (z2e-s8 at 48.62: a defend of 20 s at a skeleton beside its spawner): a fight or chore beside a spawner gives
          // way to putting it out (spawners.ts), at most one mob at hand.
          // 20e3 (pickaxeFight.ts): not the pickaxe's stand while one is at hand (its walk to the spawner bitten from behind).
          const job = putOutWanted(bot, this.atHandCount());
          // mode12 (spawners.ts spawnerKnobs.heldAsked): only where the job may begin (the gate of its start, below).
          if (job && !(spawnerKnobs.heldAsked && this.choreHeld("break_spawner"))) this.current.controller.abort(`a spawner to put out: ${job.why}`);
        }
      }
      this.shieldBeside();
      return;
    }
    // 16v (burnMeal.ts burnMealKnobs.quiet, docs/phases/16v.md): nor a ghast's ball on its way to the bot (z16a-s1r: fight_cubes
    // ended 0.7 s before the ball that threw the bot into the pool, the quiet took 0.5 s of it; the drill's balls that hit "held
    // by nothing" came in a meal's quiet).
    // gap1 (handOver.ts gapKnobs.quietYields; tobycm1 run 19: a meal's quiet second at health 4, the hoglin's hit in it): no quiet
    // while the threat is at the bot.
    if (Date.now() < this.quietUntil && !lava && !drowning && !walled && !fire && !breath && !reach && !fireball && !portal && !blast && !stranded && !spanFace && !spanShot && !(burnMealKnobs.quiet && ghastShotToStepFrom(bot)) && !(gapKnobs.quietYields && this.quietYieldsNow())) return;

    // head2 (suffocation.ts headReaction; tobycm5 run 10: 555 free_heads in a row on a boat's top, each ended at its limit): held
    // on a boat's top, a free_head that left the head in its block is not begun again: boat_top next (below).
    if (walled && headReaction(true, !!stranded, this.headKeptOnBoat) === "free_head") {
      return this.takeOver("free_head", walled, 8000, (ctx) => freeHead(ctx)).finally(() => {
        this.headKeptOnBoat = !!bot.entity && !!strandedOnBoat(bot) && headInWall(bot) !== null;
      });
    }
    // 11o: before anything that moves the body: none of it moves a bot held on a boat's top.
    if (stranded) return this.takeOver("boat_top", strandedWhy(bot), BOAT_TOP_MS, (ctx) => offBoatTop(ctx));
    if (lava) {
      // 5z: the ways out with no footing in reach, and "out" only when out (lavaEscape.ts).
      // burn1 (lavaEscape.ts afterLavaFire): once out and burning, the bucket, the water stepped into, else the meal at once, in
      // this reaction (its limit longer for it); the meal not with a mob in the sword's reach (6a: fought first).
      return this.takeOver("escape_lava", inLava(bot) ? "in lava" : "a lava hurt that nothing answered (not in lava by the body's reading)", escapeLimitMs(), (ctx) => escapeLava(ctx, { mealHeld: () => this.mobInSwordReach() }));
    }
    if (fire) {
      // 13q (z12c-s7, wallFire.ts fireOutInWalls): in walls closed on all eight cells the fire is punched out where the bot
      // stands, no step out of it (the step out lifted it over its walls into a blaze's reach).
      if (fireWallsKnobs.punchInWalls && sealedAround(bot)) return this.takeOver("out_of_fire", "standing in fire in its walls", 6000, (ctx) => fireOutInWalls(ctx));
      return this.takeOver("out_of_fire", "standing in fire", 6000, (ctx) => escapeBurning(ctx, false));
    }
    // flow1 (tobyclara1 run 21: the lava guard held the keys a cell before a lava front, the bot stood, and the lava ran into
    // its head's cell and its feet's; escape_lava only then): lava that has just appeared and runs toward the body, a step back
    // to the stand its run reaches last (lavaComing.ts); none found, none again for COMING_QUIET_MS.
    if (coming) {
      return this.takeOver("step_from_lava", coming.why, STEP_FROM_LAVA_MS, async (ctx) => {
        const text = await stepFromLava(ctx, coming);
        if (text.startsWith("no stand")) this.comingQuietUntil = Date.now() + COMING_QUIET_MS;
        return text;
      });
    }
    // A magma block burns whoever stands on it (unless sneaking): off it, as out of fire (5f: in 4m's
    // n3 a bot stood on magma 11 s, a hit a second, "discovered the floor was lava").
    // Off it means standing on something else: before, the escape counted the jump as off, the bot
    // fell back onto the magma and the reflex said "done" about 40 times in 45 s, each time cutting the
    // program that tried to build out of the pit, until the bot died there (5f, r1 director R167).
    // 25b (magmaFight.ts): not while a fight is at hand on the magma; the fight below, its sneak while it stands.
    // cube1 (smallCubes.ts swatFirst): nor while the swat of the small cube that struck the bot comes now or is under way (the
    // tick goes on to it: swatSmallCube below), by the same hold.
    if (onMagma(bot) && this.host.msSinceDamage() < 1500 && Date.now() >= this.magmaQuietUntil && !this.magmaFightHeld(this.magmaFightNow(), this.magmaSwatNow())) {
      return this.takeOver("off_magma", "standing on a magma block", 8000, async (ctx) => {
        // 9h (z7b-s6: the step off went over a lava hole into the lava, then 3 s of jumps in place against a step with
        // the hole beside it): off on foot only to a cell with no lava in, under or beside it or on the way, a way held up
        // given up at once for the next (magmaWayOff.ts).
        const way = await stepOffMagma(ctx, () => inLava(bot));
        // In lava all the same (a knock, a block gone): the lava's reaction's, not this one's (z7b-s6: 0.7 s in the lava
        // under off_magma, no escape_lava, for off_magma is one of the reactions nothing cuts).
        if (inLava(bot)) return `in lava (${way.text}): left to the lava's reflex`;
        await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
        if (!onMagma(bot)) return afterMagma(ctx, `off it: ${way.text}`);
        // No footing in reach that is not magma (a pit with a magma floor): one block up instead,
        // within three of the ground it started from (5l, climbRule.ts).
        const why = mayStandAt(reactionGround(bot), Math.floor(bot.entity.position.y + 0.2) + 1) ? await stepUpOrWhy(ctx) : "three above the ground already";
        if (why === null) return afterMagma(ctx, `no way off on foot (${way.text}): stepped up onto a carried block`);
        // Sneaking from here on while it stands on magma (no harm so), and left to the program: it
        // may know a way out the reflex does not.
        this.sneakOnMagma = true;
        bot.setControlState("sneak", true);
        this.magmaQuietUntil = Date.now() + MAGMA_LEFT_MS;
        return `still on it: no way off on foot (${way.text}), and ${why}; sneaking on it now (magma does not burn a sneaking player) until it stands on something else: dig a way out (mc.mine with allowNoDrop works bare-handed) or build one`;
      });
    }
    // 16n (z16e-s6: 60 s in powder snow in mc.wait, freeze damage every 2 s, the eat reflex's meals meanwhile, dead; the owner's
    // word: the other blocks that hurt and had no reflex too): out of the block at once (hurtingBlock.ts), before the meal and
    // the rest: powder snow, a bush or a rose round the body broken, a step away from a cactus or off a dripstone tip.
    if (hurting) {
      const block = hurting.block;
      return this.takeOver("off_hurting_block", hurting.why, HURTING_REACTION_MS, async (ctx) => {
        const text = await outOfHurtingBlock(ctx, block);
        if (text.startsWith("still")) this.hurtingQuiet = { block, until: Date.now() + HURTING_LEFT_MS };
        return text;
      });
    }
    // 20e (webCut.ts): in a cobweb with a sword carried: cut out of it at once.
    if (webbed) return this.takeOver("cut_web", webbed, CUT_WEB_MS, (ctx) => cutOutOfWeb(ctx));
    // 20e2 (webCut.ts): in a cobweb with no sword or shears: out of it on foot, the hand only where that gets nowhere.
    if (webLeave) return this.takeOver("leave_web", webLeave, LEAVE_WEB_MS, (ctx) => leaveWebOnFoot(ctx));
    // 6d: alight out of the lava and out of fire, with water at hand: put out (lavaEscape.ts).
    // burn1 (lavaEscape.ts, the owner's word of 2026-12-11): burning after the lava, water that is a walk off (no bucket, none
    // the body steps into directly) waits for the meal where one is due (burnMealFirst below: hurt, the bar under 20, food
    // carried); with the bar full the walk to it as before.
    const alight = fireWaterAtHand(bot);
    const mealBefore = !!alight && afterLavaKnobs.order && !alight.direct && burningAfterLava(onFire(bot.entity), sinceLavaNow(bot)) && this.burnMealFirst(this.host.busy) !== null;
    if (alight && !mealBefore) return this.takeOver("put_out_fire", alight.why, 8000, (ctx) => putOutFire(ctx));
    if (reach) {
      // Before the breath: its head and neck kill in seconds (4k, dragonReach.ts).
      const what = reach.phase === 3 ? "landing on" : reach.phase === 4 ? "taking off from" : "sitting on";
      return this.takeOver("out_of_dragon_reach", `in the reach of the dragon ${what} the exit portal`, 20000, (ctx) => leaveDragonReach(ctx));
    }
    // A grace ends with its time; out of the breath for a moment does not start a new one (4k: the
    // cloud at the feet came and went, each time a new grace, and the reflex never came).
    if (this.headGrace !== null && Date.now() >= this.headGrace) this.headGrace = null;
    if (fireball) return this.takeOver("dodge_fireball", fireball.why, 4000, (ctx) => dodgeFireball(ctx, fireball));
    // 7n (z1t-s4, 80.3 min: the burst took the block under the feet, 35.9 down into the lava sea): a ghast's shot on its
    // way with the floor one layer its burst takes over a drop the health does not outlive, or over lava: onto ground
    // that holds first, off its line (blastFloor.ts).
    // span1 (ghastBridge.ts): on a lava bridge one block wide no walk off it for a ghast: face_ghast for one known within 16 (a
    // program cut, a walking one too), the hit back for a farther one's ball with no stand off its line in reach (the walk on,
    // the step aside, ghast_away and the bridge's walk back where there is one, below and in the program).
    if (spanFace && !sealedIn(bot)) return this.takeOver("face_ghast", spanFace.why, SPAN_GHAST_MS + 2000, (ctx) => faceGhastOnSpan(ctx, spanFace));
    if (spanShot && !sealedIn(bot)) return this.takeOver("hit_back", spanShot.why, HIT_BACK_LIMIT_MS, (ctx) => hitBackOnSpan(ctx, spanShot));
    if (blast && !sealedIn(bot)) return this.takeOver("firm_ground", blast.why, FIRM_GROUND_MS, (ctx) => toFirmGround(ctx, blast));
    // 9y (z9u-s5, 119.8 min: 64 s stood on the end of its own bridge one block wide over a drop of 19, a ghast came in sight
    // and fired): standing still on such a floor with a ghast in sight, onto ground that holds before it fires (blastFloor.ts).
    const sighted = !blast && !sealedIn(bot) ? ghastSightThreat(bot) : null;
    if (sighted) return this.takeOver("firm_ground", sighted.why, FIRM_GROUND_MS, (ctx) => toFirmGround(ctx, sighted));
    if (breath) {
      // At the sitting dragon's head, at good health: a few more hits are worth a breath hit.
      if (this.host.busy && Date.now() - (this.host.activity.atDragonHead ?? 0) < 1000 && bot.health >= HEAD_GRACE_HEALTH) {
        if (this.headGrace === null && Date.now() >= this.headGraceAgain) {
          this.headGrace = Date.now() + HEAD_GRACE_MS;
          this.headGraceAgain = this.headGrace + HEAD_GRACE_AGAIN_MS;
        }
        if (this.headGrace !== null && Date.now() < this.headGrace) return;
      }
      // A program whose own walk is taking the bot out of the cloud is let walk out: cutting it for a
      // move of the reflex's that leaves the bot in the cloud is worse (g1 review: every goTo away was
      // cut after 0.1 to 0.9 s, and the reflex stepped up and down in the cloud until the bot died).
      // Only for the time that walk should take; then the reflex takes over as before.
      if (this.host.busy) {
        const now = Date.now();
        // 21g (dragonFight.ts portalFightKnobs.sprintGrace): the portal fight's own sprint out of the sitting dragon's breath.
        const sprinting = portalFightKnobs.sprintGrace ? fightSprintingOut(this.host.activity.breathSprintUntil, bot.health, now) : null;
        const leaving = sprinting ?? programWalkingOut(bot);
        if (leaving !== null && (!this.breathGrace || now < this.breathGrace.until)) {
          this.breathGrace ??= { until: now + leaving, from: roundPos(bot.entity.position) };
          return;
        }
      }
      this.breathGrace = null;
      // 20 s (10 before 4k): the wait for the program to let go (up to 4 s), a walk (up to 8 s), the
      // way after it and, once the bot has moved, the ways planned again from there.
      return this.takeOver("out_of_breath", "standing in the dragon's breath", BREATH_REACTION_MS, (ctx) => leaveBreath(ctx));
    }
    if (this.breathGrace) {
      const from = this.breathGrace.from;
      this.breathGrace = null;
      const here = roundPos(bot.entity.position);
      // Not after a death: the respawn is out of the cloud, but no walk took it there.
      if (Math.hypot(here.x - from.x, here.z - from.z) < 20) this.host.addEvent("out_of_breath", `standing in the dragon's breath at (${from.x}, ${from.y}, ${from.z}); left to the program, whose walk took it out; now at (${here.x}, ${here.y}, ${here.z}) with health ${Math.round(bot.health)}/20`);
    }
    if (portal) {
      return this.takeOver("out_of_portal", `in a nether portal in the overworld without the full set: ${portal.missing.join(", ")}`, 8000, async (ctx) => {
        const out = await stepOut(ctx);
        return out ? `stepped out of it; ${kitRefusal(portal)}` : `no free cell to step out to; ${kitRefusal(portal)}`;
      });
    }
    if (portalOut) {
      return this.takeOver("out_of_portal", "in a nether portal in the Nether with its work open and the kit and food fine (13h)", 8000, async (ctx) => {
        const out = await stepOut(ctx);
        return out ? `stepped out of it; ${portalOut}` : `no free cell to step out to; ${portalOut}`;
      });
    }
    if (drowning || pulledDown) {
      const trail = this.trail.slice();
      // drw2 (drownedReach.ts drownedReachKnobs.surface): drw1's strokes at a drowned in reach beside the way up.
      return this.takeOver("surface", drowning ? airWhy(bot.oxygenLevel ?? 20, bot.health, DROWNING_AT_OXYGEN) : "pulled down by a bubble column over magma", 14000, (ctx) => besideTheWayUp(ctx, () => breatheUnderWater(ctx, () => swimUp(ctx, trail))));
    }
    // 7i: the watchdog's own condition, apart from the trigger above: hurts no reaction answered (airHurts.ts).
    if (airHurt) {
      const trail = this.trail.slice();
      // 8d: the hurts say in_wall: with the head looking free the cells round the eyes are dug all the same (suffocation.ts).
      if (airHurt.kind === "in_wall") return this.takeOver("free_head", airHurt.why, 8000, (ctx) => freeHead(ctx, { hurting: true }));
      return this.takeOver("surface", airHurt.why, 14000, (ctx) => besideTheWayUp(ctx, () => breatheUnderWater(ctx, () => swimUp(ctx, trail))));
    }
    // 7m: in a boat on the water (boatWater.ts) the ride is the way: no reaction but the life-saving ones above starts beside it (a flight or a fight would leave the boat mid-water).
    if (ridingBoat(bot)) return;
    // mount1 (mount.ts): seated in or on something that stood there, as in the boat above: no reaction but the life-saving
    // ones begins, until a mob has hit the bot; from then the reflexes are as on foot, and the first that takes the body
    // gets off (react).
    if (seatedNow(bot)) {
      const hit = recentHits(bot, SEAT_HIT_MS).filter((h) => isMob(bot, h.id)).pop();
      if (quietInSeat(true, hit ? Date.now() - hit.t : null)) return;
    }

    // 5w/5y, THE BLAZE CAGE (cagePhase.ts, blazeCage.ts), set only while a mc.blazeCage call runs.
    // Closed ("farm", the owner's exception): no reaction here but the life-saving ones above (lava, the
    // head in a wall, air, the dragon's; and the fall breaker), no shield (shieldBeside): the skill
    // fights in melee, eats, puts out the fires in its room, walls in at a real emergency and picks up
    // the rods itself. Open still ("build": the thinning from range, the way in, the build; 5y, the
    // owner's direction: the standing rules hold until the cage is closed): a dangerous group is run
    // from at once, through or past them (the flight cuts the call; the model calls again), and the
    // shield goes up beside the skill while a shot comes; one mob that strikes at hand fought with the
    // shield, a blaze or a plain mob within reach, the meals and the emergency walls are the skill's own
    // between its blocks (blazeCage.ts fendOff), so that no other reaction cuts the build.
    if (caged) {
      // 21a (blazeCage.ts cageThroughKnobs.through, docs/phases/21a.md): while the build goes through (`through`, set by the
      // skill armoured), neither the flight nor the shield: the room built whatever happens round it, the walls under its mark.
      if (caged.phase === "build" && !caged.through) {
        const near5y = sealedIn(bot) ? [] : nearbyEntities(bot, { kind: "hostile", maxDistance: FLEE_DISTANCE });
        const danger5y = this.dangerNow(near5y);
        if (danger5y.flee && !sealedAround(bot) && Date.now() >= this.fleeQuietUntil) {
          return this.takeOver("flee_group", dangerText(danger5y), 90000, async (ctx) => {
            const text = await fleeGroup(ctx, { plain: danger5y.crowd !== undefined });
            if (text.startsWith("no way out")) this.fleeQuietUntil = Date.now() + 10000;
            return text;
          });
        }
        // 27a (cagePhase.ts salvoWalk, the owner's word of 2026-12-12): beside the build's own walks no shield (it comes up at the stand).
        if (this.host.busy) {
          if (caged.salvo && salvoWalk(caged, walkingNow(bot))) endGuard(bot);
          else this.shieldBeside();
        }
      }
      return;
    }
    // mode3, THE SAND TRAP (trapPhase.ts, sandTrap.ts), set only by a mc.buryWarden call: no reaction here but the
    // life-saving ones above. The deep dark's own answers (the leave at a shrieker's warning, the quiet way and the flights
    // from a warden, a chore) would take the bot from the shrieker it calls with and from the warden it walls in and holds.
    if (trapPhaseKnobs.standBack && trapPhase(bot)) return;
    // wither1, THE WITHER'S FIGHT (witherPhase.ts, witherFight.ts), set only while a mc.fightWither call has a wither out: as above.
    if (witherPhase(bot)) return;
    // 6p: the night's care at the surface by the gear (caution.ts), and the night for the trace (nightWatch.ts).
    const care = cautionOf(bot);
    noteNight(bot, care);
    // Sealed in, nothing reaches or sees the bot: running or fighting would only open the shelter
    // (5a round 2, w7: a zombie 5.7 blocks off through the ground, the flee dug out of a roofed hole).
    // 18k (wallGap.ts wallGapKnobs.reach, z18f-s7: a blaze in the diagonal cell struck the walled-in bot 9 times through a
    // fence's open corner, no reflex; the meal's cut read it "in reach" 21 times): not with a known hostile in the sword's reach.
    // wall3 (wallsBeside.ts): in the walls of the hold beside the reflexes as under a roof: a mob that reaches the bot (in the
    // sword's reach) is answered as ever, one that does not is not gone after (the first drill: the defend at a wither skeleton
    // that had fallen down the drop dug the bot down out of its walls after it, 205 to 201).
    const walledShut = sealedIn(bot) || (wallDropKnobs.on && heldWallsActive(bot, solidOf(bot)));
    const sealed = sealedForTick(walledShut, () => this.hostileInReach());
    // Neutral mobs (zombified piglins, endermen, piglins while wearing gold) are not in this list until one attacks.
    // 12m, the owner's word (mobKnown.ts): only the mobs the bot knows of, in either profile: seen in the view's frustum (or a
    // moment ago), heard with nothing between, its hit, a creeper's lit fuse. One near behind a wall triggers nothing.
    // 12o, the owner's word (smallCubes.ts): of those, not the smallest magma cubes, unless the plan's step is after magma
    // cream or the cubes: no reaction goes after one; one that strikes the bot is struck once where it stands
    // (swatSmallCube). The measure: their blow pushes 1.4 blocks as any mob's: one at hand whose push carries the bot over a
    // deadly edge is fought as before (smallCubeAtRim).
    const cubesSought = stepWantsCubes(bot);
    // 26a (creaking.ts creakingKnobs.on, docs/phases/26a.md): nor a creaking bound to its heart (nothing hurts it; face_creaking below).
    const letBe = (e: EntityInfo): boolean => (cubeLetBe(bot.entities[e.id], cubesSought) && !smallCubeAtRim((p) => bot.blockAt(p), bot.entity.position, e.position, bot.health)) || creakingLetBe(bot.entities[e.id], creakingSightOf(bot));
    const known = sealed ? [] : knownHostiles(bot, FLEE_DISTANCE);
    const hostiles = known.filter((e) => !letBe(e));
    // 17i, the owner's word (smallCubes.ts smallSwarmKnobs): three or more small cubes about the bot (SWARM_RADIUS) are fought
    // by fight_cubes below with the sword, as the medium and big ones; they stay out of `hostiles` (no flight or other fight
    // counts them, as 12o).
    const swarm = smallSwarmKnobs.on && !cubesSought ? known.filter((e) => smallCubeAbout(bot.entity.position, bot.entities[e.id])) : [];
    const swarmed = swarmFought(swarm.length) ? swarm : [];
    // 11d: their distances at this look, for one coming at the bot at a rim (rimCharge.ts).
    // 19d8 (docs/phases/19d8.md): out to RIM_CHARGE_NOTE (12, the far look's 10 and two), for the reading beyond the look of 8.
    this.closing.note(hostiles.filter((e) => e.distance <= RIM_CHARGE_NOTE));
    // Not from the dragon (4k): its reach on the portal has its own reflex, and in flight it is the
    // program's (in 4k's first g2 round three flights from it ended under it, in its reach).
    const nearest = hostiles.find((e) => !LEFT_TO_THE_PROGRAM.has(e.name));
    // A hovering shooter is only fought once it is in reach; further off it is hidden from (below).
    // Never the dragon (4j): a sword reaches it only as it swoops past, and the fight holds the bot
    // where its breath lands (4i: twice fought from a tower or a cage top, once for 20 s, before a
    // death in the breath). The sitting dragon on the portal is the program's to attack.
    // Only what the sword can hit (5n: in 5l's runs H to M the defend reflex took 53 mobs it could not
    // reach, "went out of reach after 0 to 3 hits", "stayed out of reach ... for 8 s"; a wither
    // skeleton 1.9 off behind a block cut five programs in a minute): a hovering shooter (a blaze)
    // only within the sword's reach, any other mob only in sight (one behind a wall or through a floor
    // cannot hit the bot either; one in sight that walks up comes into reach).
    const hittable = (e: EntityInfo): boolean => {
      const entity = bot.entities[e.id];
      if (!entity) return false;
      if (entityInReach(bot, entity).ok) return true;
      return !NOT_CHASED.has(e.name) && entityInSight(bot, entity);
    };
    // 7l: not one that is always run from (the server test: hurt 2 s before, the defend reflex walked to a creeper 7.6 off).
    // 19e2 (foodOutBlazes.ts, docs/phases/19e2.md): on the FOOD OUT walk a blaze at hand is not the defend's (the walk goes on, the
    // guard's shield beside it), unless it strikes with the walk getting no block on; the nearest of another kind is, as before.
    // 19e3 (docs/phases/19e3.md): with all the rods carried the same, on mc.goTo and on the hunt's walk out of the fortress first.
    const standBack = standBackOf(bot, this.host.busy && callsInFlight(bot).includes("goTo"), this.trail[this.trail.length - 1]?.t ?? null, undefined, this.host.busy && walkingOutNow(bot));
    const nearestMelee = hostiles.find((e) => e.distance <= ATTACKER_RANGE && !NO_MELEE.has(e.name) && !alwaysFled(e.name) && !LEFT_TO_THE_PROGRAM.has(e.name) && !(NOT_CHASED.has(e.name) && e.distance > DEFEND_RANGE) && hittable(e) && !drownedLeftAlone(bot, bot.entities[e.id]) && !standBack(e));
    // 15i, the owner's word (creeper.ts creeperKitKnobs): in the full kit no creeper is run from (its blast is met with the shield).
    const creeperStand = hostiles.some((e) => e.name === "creeper" && e.distance <= CREEPER_RANGE) && kitMeetsCreepers(fullKit(careGearOf(bot)));
    const creeper = hostiles.find((e) => ALWAYS_FLEE.has(e.name) && e.distance <= CREEPER_RANGE && !(creeperStand && e.name === "creeper"));
    const wasHit = !sealed && this.host.msSinceDamage() < 3000;
    const armed = chooseWeapon(bot) !== null;
    // 17c2 (parched.ts weakFlees, parchedKnobs.weakFlee, the owner's word: "weakened ... under 2 damage does nothing and he
    // should flee"): weakened so that the weapon's hit is 2 or less (17c's threshold), the bot is bare-handed as far as a fight
    // goes: no fight at hand in the low-health branch, no defend's chase, no 8v cycle; the flight of a bot with no weapon (below,
    // 13w's from a walking shooter) instead. Its words, or null. The kinds the owner has fought whatever (WEAK_STILL_FOUGHT) as before.
    const weakNow = armed && weakFlees(chooseWeapon(bot), weaknessOf(bot)) ? weakWordsOf(bot, chooseWeapon(bot)) : null;
    const hitBy = lastAttacker(bot);
    // 5s: a drowned's trident from the water at a bot out of it with no shield is not gone after (the
    // defend reflex walked it back into the water from the shore the swim away had reached: the server test).
    // 6d, the owner's rule: no drowned is gone after into the water, nor fought while the bot is in it (waterThreats.ts).
    // drw2 (drownedReach.ts drownedReachKnobs.shore): but one in the water within the sword's reach of the bot on dry land is
    // the defend's, struck from where the bot stands (here, as above in nearestMelee).
    const intoTheWater = (e: EntityInfo): boolean => drownedLeftAlone(bot, bot.entities[e.id]);
    const attacker = wasHit && hitBy && Date.now() - hitBy.t < 3000 ? nearbyEntities(bot, { kind: "hostile", maxDistance: RANGED_ATTACKER_RANGE }).find((e) => e.id === hitBy.id && !NO_MELEE.has(e.name) && !alwaysFled(e.name) && !NOT_CHASED.has(e.name) && hittable(e) && !intoTheWater(e) && !letBe(e)) : undefined;
    // chk3b (blazeBlow.ts blazeBlowKnobs.blow): a blaze whose own blow (not its fireball) struck the bot within 10 s, within 8: the
    // defend's below as a mob that struck, its hit no shot (the shot's take_cover below leaves it). Not from inside walls.
    const blowStruck = (!sealed && !sealedAround(bot) ? blazeBlowFrom(blowsOn(bot), hostiles, Date.now()) : null) ?? undefined;

    // 5r: one mob that strikes at hand against a group (readMelee): one alone at hand is fought with
    // the shield by its kind; two or more hostiles at hand or near, or shooters in sight, break off.
    const melee = readMelee(
      hostiles,
      (e) => shieldKind((bot.entities[e.id] ?? e) as never),
      (e) => hittable(e) || (NOT_CHASED.has(e.name) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position)),
      wasHit && hitBy && Date.now() - hitBy.t < 3000 ? hitBy : null
    );

    // 16f (deepDark.ts, the owner's "Measure + quiet flight"): a warden known within QUIET_CLEAR that does not attack yet (out
    // of the ground, sniffing, searching: not roaring, its anger under 80, no blow): away from it quietly, sneaking within its
    // hearing (deepDarkWalk.ts quietAway); once it attacks, 15i's flight below.
    const quiet = this.quietFromWarden(sealed);
    if (quiet) {
      return this.takeOver("quiet_away", quiet.why, QUIET_MS, async (ctx) => {
        const text = await quietAway(ctx, quiet.id);
        // It attacks: 15i's flight at the next tick, no quiet half second.
        if (text.startsWith("the warden attacks")) this.choreCutNow = true;
        else this.quietAgain = Date.now() + QUIET_AGAIN_MS;
        return text;
      });
    }
    // 16f (deepDarkKnobs.boom, the attack drill: 15i's flight ended 14 off, inside its sonic boom's 15, the trail's retreat in
    // legs of 3 or 4 blocks, and the bot stood there under a boom of 6 each 5 s until it died at 44 s): from a warden known
    // within BOOM_CLEAR that attacks, the open flight (no way back along the trail) until none is within BOOM_CLEAR.
    // mode5 (wardenRun.ts, docs/phases/mode5.md: five deaths of mode4's second wave, each flight ended 14 or 15 off a warden that
    // walks as fast as the body sprints): from a warden known within RUN_FROM that attacks, 16k's refuge where the ground has one
    // (a place out of its boom's reach it cannot follow to: the body stays there), else the run: on, in long legs, the jump key
    // held on the straights, until it no longer attacks. Not from 16k's refuge, and not for WARDEN_AGAIN_MS after a run with no way on.
    const runFrom = wardenRunKnobs.run && !sealed && Date.now() >= this.wardenAgain && !atRefuge(bot) ? knownHostiles(bot, RUN_FROM, "warden").find((e) => neverFought(e.name) && attacksNow(bot, bot.entities[e.id])) : undefined;
    if (runFrom) {
      return this.takeOver("flee", `${runFrom.name} ${runFrom.distance} blocks away, attacking: never fought, away from it at a run until it no longer attacks, never past it`, RUN_LIMIT_MS, async (ctx) => {
        const from = ctx.bot.entity.position.clone();
        expectRun(ctx.bot, true);
        let fled: string;
        try {
          fled = await flee(ctx, null, this.rewind, BOOM_CLEAR);
        } finally {
          expectRun(ctx.bot, false);
        }
        const still = ctx.bot.entities[runFrom.id];
        if (atRefuge(ctx.bot) || !still || !attacksNow(ctx.bot, still)) return fled;
        const went = ctx.bot.entity.position.distanceTo(from);
        // 16k's place looked for again after each leg of the run (wardenRun.ts `refuge`).
        const toRefuge = async (): Promise<boolean> => {
          expectRun(ctx.bot, true);
          try {
            await flee(ctx, null, this.rewind, BOOM_CLEAR);
          } finally {
            expectRun(ctx.bot, false);
          }
          return atRefuge(ctx.bot);
        };
        const run = await wardenRun(ctx, runFrom.id, toRefuge);
        if (run.end === "no way") this.wardenAgain = Date.now() + WARDEN_AGAIN_MS;
        // It no longer attacks: 16f's quiet way at the next tick.
        if (run.end === "calm") this.choreCutNow = true;
        return went >= 3 ? `${fled}; then ${run.text}` : run.text;
      });
    }
    const boomFrom = deepDarkKnobs.boom && !sealed ? knownHostiles(bot, BOOM_CLEAR - 1).find((e) => neverFought(e.name) && attacksNow(bot, bot.entities[e.id])) : undefined;
    if (boomFrom) return this.takeOver("flee", `${boomFrom.name} ${boomFrom.distance} blocks away, attacking: never fought, away out of its sonic boom's reach`, 15000, (ctx) => flee(ctx, null, this.rewind, BOOM_CLEAR));
    // 15i (z15i-s11, threats.ts neverFought): a warden known within WARDEN_RANGE: the flight at once, never a fight. 16f: with
    // the quiet way, one that attacks.
    const warden = hostiles.find((e) => neverFought(e.name) && e.distance <= WARDEN_RANGE && !(deepDarkKnobs.quiet && !attacksNow(bot, bot.entities[e.id])));
    if (warden) {
      const trail = this.retreatTrail();
      return this.takeOver("flee", `${warden.name} ${warden.distance} blocks away: never fought, away out of its reach`, 15000, (ctx) => flee(ctx, trail, this.rewind));
    }
    // 16k (wardenFlight.ts, the owner's "Yes, never past it"): one that attacks farther, in its sonic boom's reach (15 across, 20 up
    // or down, through walls; 16f: 15i's flight ended 14 off it, a boom each 5.1 s): the same flight, out of its reach never
    // past it; after one that found no way out of it, not again for WARDEN_AGAIN_MS.
    const boomed = sealed || Date.now() < this.wardenAgain ? undefined : wardenInBoomReach(bot);
    if (boomed) {
      return this.takeOver("flee", `${boomed.name} ${boomed.distance} blocks away, attacking: never fought, out of its sonic boom's reach (15 across), never past it`, 15000, async (ctx) => {
        try {
          return await flee(ctx, null, this.rewind);
        } finally {
          if (wardenInBoomReach(ctx.bot)) this.wardenAgain = Date.now() + WARDEN_AGAIN_MS;
        }
      });
    }
    // 26a (creaking.ts, faceCreaking.ts, docs/phases/26a.md; z26e: nine defends of 20 s at a creaking that nothing hurts, two swords
    // broken, every program cut for five minutes, the hits taken while the bot looked away, the flight caught): a creaking bound to its
    // heart that is after the bot (awake, known within FACE_RANGE) or struck it is faced, backed away from with the look held (it
    // stands while looked at) until it falls still, its heart broken when in sight and reach. Never a blow, never a flight from it.
    const creaking = sealed ? null : this.creakingNow();
    if (creaking) {
      return this.takeOver("face_creaking", creaking.why, FACE_CREAKING_MS + 2000, async (ctx) => {
        const text = await faceCreaking(ctx, creaking.id);
        if (/no way back|time up|still awake/.test(text)) this.creakingAgain = Date.now() + CREAKING_AGAIN_MS;
        return text;
      });
    }
    // 16f (deepDark.ts, the owner's "Yes, as proposed"): a sculk shrieker's warning with the bot in the shriekers' reach:
    // out of it at once, walking, before any fight, chore or meal.
    // Not with a warden known near (its answers above; no warning counts with one out).
    if (deepDarkKnobs.warned && freshWarning(bot) > 0 && Date.now() >= this.leaveAgain) {
      if (inWarnedReach(bot, bot.entity.position) && !wardenKnown(bot)) return this.leaveReach("a sculk shrieker warned");
      answerWarning(bot);
    }
    // 19a (waterThreats.ts tridentDodgeKnobs.reach, z19f-s7: three tridents from 18.0, 17.6 and 15.7 before the flight): the trident
    // drowned known within TRIDENT_REACH too, not only within the flight's 16.
    const wet = waterThreat(bot, { hostiles: sealed ? hostiles : withTridentReach(bot, hostiles), hitBy: wasHit ? hitBy : undefined, armed, fleeAt: fleeAt(bot, hostiles) });
    if (wet) return this.takeOver(wet.name, wet.why, wet.timeoutMs, wet.react);
    // 7o (z1v-s6b): polar bears within 12, never fought: walked off from before one comes, a pillar against one coming (bearAnswer.ts).
    const bear = hostiles.some((e) => e.name === "creeper" && e.distance <= CREEPER_RANGE) && !creeperStand ? null : bearAnswer(bot, hostiles, wasHit ? hitBy : null, (c) => flee(c, this.retreatTrail(), this.rewind));
    if (bear && this.mayReact(bear.id)) {
      // 15g (bearAnswer.ts `bearKnobs.fight`, the owner's word of 2026-12-01): in the water with no land the fight is the way,
      // as after a flight that found none (5x's quiet): no group flight cuts it while it lasts (two bears weigh a group by
      // 7o's read; the server test's first fix arm: the fight cut after 0.7 s each time, "a dangerous group near", 2 of 2 dead).
      if (bear.name === "fight_close") {
        const until = Date.now() + bear.timeoutMs;
        this.fleeQuietUntil = Math.max(this.fleeQuietUntil, until);
        const react = bear.react;
        return this.takeOver(bear.name, bear.why, bear.timeoutMs, async (ctx) => {
          try {
            return await react(ctx);
          } finally {
            if (this.fleeQuietUntil === until) this.fleeQuietUntil = 0;
          }
        }, bear.id);
      }
      return this.takeOver(bear.name, bear.why, bear.timeoutMs, bear.react, bear.id);
    }
    // old3b (bruteWalls.ts stayInWalls): not the brute's flight from inside walls round the bot; it stays in them.
    if (creeper && !stayInWalls(creeper.name, sealedAround(bot))) {
      const trail = this.retreatTrail();
      // old3b (bruteWalls.ts heldWallsFlight): the brute's flight holds its no-way end's walls past its limit (react's atLimit).
      this.heldWallsNext = heldWallsFlight(creeper.name);
      return this.takeOver("flee", `${creeper.name} ${creeper.distance} blocks away`, 10000, (ctx) => flee(ctx, trail, this.rewind));
    }
    // 23a (floatingFloor.ts, floatingFloorKnobs.stepOff; the owner's word after z23c): standing still on a floating falling block
    // (gravel, sand, concrete powder with a free cell under it) with no walk under way: off it on foot to a floor that holds,
    // after the flights above and before the answers below (those that stand step off first themselves: floorFirst).
    const floatStill = this.floatingStill();
    if (floatStill) return this.offFloatingFloor(floatStill);
    // 17j (burnMeal.ts lavaBurnKnobs.first, docs/phases/17j.md; the owner's word of 2026-12-02: "wall in while burning, before the
    // other reflexes ... first heal there safely, then fight or flee"): burning after the lava, low (fleeAt) with a
    // dangerous mob about, the walls where they can close come before the answers below: 9m's fight after a cut, 8v's skeleton
    // answers, the night's dig-in and way below, the enderman nook, the group's flight (5r), the spawner, the outpost, the ghast's
    // bow and the guard, the crowd's break-off, the witch, the burn meal, the low-health branch (the fight at hand, the climb,
    // cover, the flight), the cube fight and the defend; healed in them, the fight or the flight after. Not over a ghast's ball on
    // its way (its answer first, 16v and 16q), nor over what comes above (the warden, the water, a bear, a creeper).
    if (lavaBurnKnobs.first && lavaBurnKnobs.walls && burningAfterLava(onFire(bot.entity), sinceLavaNow(bot)) && !ghastShotToStepFrom(bot)) {
      const shotWithinNow = onFire(bot.entity) ? BURNING_SHOT_MS : 3000;
      const shotNow = wasHit && hitBy && Date.now() - hitBy.t < shotWithinNow ? hostiles.find((e) => e.id === hitBy.id && SHOOTERS.has(e.name) && e.distance <= RANGED_ATTACKER_RANGE) : undefined;
      const wallsNow = this.lavaWallsNow(nearest, hostiles, shotNow, sealed);
      if (wallsNow && this.mayReact(wallsNow.id)) {
        this.lavaWallsAgain = Date.now() + LAVA_WALLS_AGAIN_MS;
        return this.takeOver("break_off", wallsNow.why, 45000, (ctx) => bunker(ctx, { wallsFirst: true, healFirst: true }), wallsNow.id);
      }
    }
    // 9m (z9g-s6, hurtStanding.ts): a reaction just cut for holding the bot standing while a mob struck it: with a weapon
    // and a mob that strikes at hand, the fight where it stands by the shield rule (8y's stuckFight.ts), not that reaction
    // again; else the tick goes on as ever.
    // 9u, the owner's word (2026-11-24): in danger by the tick's own readings below (the 5r group's flight; the low-health
    // flight: fleeAt with a mob within 8), the flight first: no fight here, the tick goes on to its own answer, and the
    // reaction it starts is marked as the flight after the cut (react). That flight cut again (its chain), or ended where it
    // began with a mob at hand (react's end), is answered by the fight here (hurtStanding.ts afterCut): no cut, flee, cut
    // going round; from a group then no new group flight for 5r's 10 s (as after one that found no way out).
    const stood = this.stoodCut;
    if (stood) {
      this.stoodCut = null;
      const atHand = armed && Date.now() - stood.at <= STOOD_FIGHT_WITHIN_MS ? knownOnly(bot, mobsAtHand(bot)) : [];
      if (atHand.length > 0) {
        const ofCutFlight = this.cutFlight !== null && stood.since === this.cutFlight.since;
        // 10m2 (hurtStanding.ts cutShooterKnobs.known): a shooter known by sight or by its arrow counts in the group read here.
        // 10m3 (docs/phases/10m3.md, hurtStanding.ts cutCrowdKnobs.wide): the crowd at hand counted the knockback's block wider here.
        const group = !sealed && !sealedAround(bot) ? this.dangerNow(hostiles, hittable, cutShooterKnobs.known, cutCrowdKnobs.wide) : null;
        const groupRuns = !!group?.flee && Date.now() >= this.fleeQuietUntil;
        const low = !sealedAround(bot) && !!nearest && nearest.distance <= ATTACKER_RANGE && bot.health <= fleeAt(bot, hostiles);
        const danger = groupRuns && group ? `a dangerous group near: ${dangerText(group)}` : low && nearest ? `health ${Math.round(bot.health)}/20 with ${nearest.name} ${nearest.distance} blocks away` : "";
        // 8y's measure (cobweb.ts bodyInWeb): in a cobweb a flight gets 0.1 a second, the same stuck flight again.
        const webbed = !!danger && bodyInWeb((p) => bot.blockAt(p)?.name === "cobweb", bot.entity.position);
        if (afterCut({ group: groupRuns, low, ofCutFlight, webbed }) === "flight") {
          this.cutFlightNext = { words: `the flight first after the cut (${stood.name} held the bot standing: ${stood.why})`, ...(groupRuns ? { group: true } : {}) };
        } else {
          if ((ofCutFlight || webbed) && groupRuns) this.fleeQuietUntil = Date.now() + 10000;
          const again = ofCutFlight && danger ? `; the flight after the last cut got nowhere (${danger})` : webbed ? `; in a cobweb, no flight gets out (${danger})` : "";
          // 20a (flightWay.ts `dig`, z20e-s6: "no pillar and no walls there" with 132 blocks carried, the walls never tried in this
          // chain, a nook a step off): the flight after the cut got nowhere, below ground in the overworld: into the wall at once
          // (19c's dig-in, else the walls where they close), the fight where it stands only where neither went (its words true).
          const dig = flightWayKnobs.dig && ofCutFlight && !!danger && normalizeDimension(bot.game?.dimension) === "overworld" && undergroundAt(bot) && !!wallBlock(bot);
          // 18e (weakNoHarmWalls): weakened so that the hit does no damage, the walls where they close, not this fight.
          // 21b (healFirst.ts lowNoMeleeWay, healFirstKnobs.noMelee): at low health a pillar or the roofed walls where they can be had, not this fight.
          return this.lowNoMelee(`${stood.name} held the bot standing (${stood.why})${again}, ${atHand[0].name} ${atHand[0].distance} blocks away`, atHand[0], hostiles) ?? this.weakNoHarmWalls(`${stood.name} held the bot standing (${stood.why})${again}, ${atHand[0].name} ${atHand[0].distance} blocks away`, atHand[0]) ?? (dig
            ? this.takeOver("break_off", `${stood.name} held the bot standing (${stood.why})${again}, ${atHand[0].name} ${atHand[0].distance} blocks away: into the wall below ground, else the fight where it stands`, 45000, async (ctx) => {
                const hits = Math.max(hurtsWithin(bot, CAVE_DIG_HITS_MS), recentHits(bot, CAVE_DIG_HITS_MS).length);
                const dug = await this.digIntoWall(ctx, hits, "the flight after the cut got nowhere, below ground");
                return dug || (await fightWhereStuck(ctx, "no nook and no walls there"));
              })
            : this.takeOver("fight_close", `${stood.name} held the bot standing (${stood.why})${again}, ${atHand[0].name} ${atHand[0].distance} blocks away: the fight where it stands, with the shield`, STUCK_FIGHT_MS + 2000, (ctx) => fightWhereStuck(ctx, flightWayKnobs.dig ? "no pillar or walls tried" : undefined)));
        }
      }
    }
    // 5r, the owner's direction: too many dangerous mobs near (a group of mobs that strike, or one
    // with shooters, by health and fire): away at once, the quickest way to safety, through or past
    // them if that is it; walled in only where the terrain leaves no way out. Before any guard, fight
    // or break-off, so none holds the bot in place. One mob that strikes alone is fought (below).
    // Not from inside walls already round the bot (no way out there), nor again within 10 s of a flight
    // that found none and had no blocks (the fight is the way then).
    // 8v, the owner's word (shooterFight.ts): skeletons about, nothing else near. Critical health: walled in at once by
    // placing blocks (8n's walls), before the night's dig-in (that one now only with no blocks); low health or more than a
    // few of them: the flight at once (zigzag); else, armed with a shield, the fight's cycle. Below, after the group's flight.
    const shooters8v = sealed ? null : this.shooterAnswerNow(hostiles, hittable);
    if (shooters8v?.answer === "walls" && this.mayReact(shooters8v.id)) {
      // 7r's hold in them (the owner's word: until healed, else till the day; the next program waits): the walls' own hold
      // (bunker: to 16, or 8 s with no hurt), then, still in them and not healed, the low hold (respawnNight.ts holdLow).
      return this.takeOver("break_off", shooters8v.why, LOW_HOLD_MS + LOW_HOLD_SLACK_MS, async (ctx) => {
        this.lowWalls = true;
        this.shooterWalls = true;
        try {
          const built = await bunker(ctx, { wallsFirst: true });
          if (!sealedAround(bot) || bot.health - poisonToCome(bot) >= HEALED_AT) return built;
          return `${built}; ${await holdLow(ctx, bot.entity.position.floored(), { walls: true })}`;
        } finally {
          this.lowWalls = false;
          this.shooterWalls = false;
        }
      }, shooters8v.id);
    }
    // 7j (z1r-s8): low at night at the surface with shooters about, a hole and a block over it, not a long run
    // (respawnNight.ts judgeLowDigIn; digInKnobs). 7r, the owner's word: on by default, held until healed, else till the day.
    const lowDigWhy = this.lowDigInNow(care, sealed, hostiles);
    if (lowDigWhy) {
      return this.takeOver("dig_in", lowDigWhy, LOW_HOLD_MS + LOW_HOLD_SLACK_MS, async (ctx) => {
        this.lowDigIn = true;
        try {
          return await digIn(ctx, { low: true });
        } finally {
          // Not again for a while: a failed one (no ground for it) and one the program walked out of alike.
          this.lowDigIn = false;
          this.digInQuietUntil = Date.now() + 60000;
        }
      });
    }
    // 17d, the owner's word (z17d-s5: at 3/20 with nothing to eat the model dug a stair at night, a zombie in the cave it opened
    // killed it; gatherFood.ts judgeLowNight, lowHuntKnobs.night): too hurt for the night (under HUNT_FLOOR, nothing that heals)
    // at night at the surface, no mob within the hole's leads (the flight first, as before), no bed to be had: walled in at once
    // where it stands (8v's walls, placed) and 7r's hold in them until the day, held over the next program as 8v's.
    const lowNightWhy = this.lowNightNow(care, sealed, hostiles);
    if (lowNightWhy) {
      return this.takeOver("break_off", lowNightWhy, LOW_HOLD_MS + LOW_HOLD_SLACK_MS, async (ctx) => {
        this.lowWalls = true;
        try {
          const built = await bunker(ctx, { wallsFirst: true });
          if (!sealedAround(bot) || bot.health - poisonToCome(bot) >= HEALED_AT) return built;
          return `${built}; ${await holdLow(ctx, bot.entity.position.floored(), { walls: true })}`;
        } finally {
          this.lowWalls = false;
          // Walls that did not close: not again at once (the flight's and the others' answers meanwhile).
          if (bot.entity && !sealedAround(bot)) this.lowNightQuietUntil = Date.now() + LOW_NIGHT_AGAIN_MS;
        }
      });
    }
    // 7q (z1t-s2: eight flights in 2.3 min at night at the surface by a pillager outpost, the mobs back after each, shot
    // dead): flights that do not shake them at night at the surface, the way below: a shaft down, a block over the head,
    // the night's work there (nightBelow.ts); not with one at hand (fought or fled first by what follows).
    const belowWhy = goBelowWanted(bot, care.night, sealed, hostiles);
    if (belowWhy) {
      // 14w, the owner's word ("the first thing he should have done is craft a bed"; placeRoom.ts bedRoomKnobs.first): the bed first
      // when it can be had now (nightBed.ts bedWanted: no monster within the game's 8), the way below only after it.
      // pass1 (cityPass.ts): no bed set on an ancient city's ground (mode1b: one set among its shriekers).
      const bedFirst = bedRoomKnobs.first && !cityHoldsChores(bot) ? bedWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand: (this.handLock ??= this.host.context(new AbortController().signal).hand) }) : null;
      if (bedFirst) return this.takeOver("sleep", bedFirst.why, BED_REACTION_MS, (ctx) => sleepTheNight(ctx, bedFirst));
      return this.takeOver("go_below", belowWhy, GO_BELOW_MS, async (ctx) => {
        const text = await goBelow(ctx, { flee: (c) => flee(c, this.retreatTrail(), this.rewind) });
        // 24a (nightBelow.ts goBelowKnobs.handOver; z24f's blow in the quiet half second at 960.7 s): one at hand at its end, the
        // reflexes' next tick at once.
        if (handsOver(text)) this.choreCutNow = true;
        return text;
      });
    }
    // 10u (endermanGroup.ts, the owner to confirm): two or more angry endermen known near: into a nook under a roof, struck from
    // there (a flight gets nowhere from them, walls keep none off). None to be had where it stands: the group's rules below.
    // 12l (the owner's word): the nook only without full gear or above the fight's count, with the time to dig it, and not again
    // in the same encounter once one failed; the fight's answer is the defend reflex's below (the group read lets it be).
    const nook = this.nookNow(sealed);
    if (nook && this.mayReact(nook.target)) {
      return this.takeOver("nook", nook.why, NOOK_HOLD_MS + 40_000, async (ctx) => {
        let made = false;
        try {
          const text = await nookAgainst(ctx, nook.plan);
          made = !nookFailed(text);
          return text;
        } finally {
          if (!made) this.enderEncounter.failed = true;
        }
      }, nook.target);
    }
    // 10m2 (hurtStanding.ts cutShooterKnobs.known): in the tick that answered a cut with the group's flight, the group read as the
    // cut's (a shooter known by sight or by its arrow counts): the flight it answered is this one (with the cut's read alone,
    // cutFlee9u "grouparrow" 3 of 8: the cut's read counted the skeleton, this one in the same tick did not, out of its line
    // of sight, and the defend's fight at the zombies followed).
    // 10m3 (hurtStanding.ts cutCrowdKnobs.wide): so too the crowd counted the knockback's block wider in that tick.
    // old3 (crowdCut.ts flightRead): within a moment of 5r's cut for a crowd at hand, the flight on the cut's read where this one has none.
    const danger = flightRead(this.dangerNow(hostiles, hittable, cutShooterKnobs.known && this.cutFlightNext?.group === true, cutCrowdKnobs.wide && this.cutFlightNext?.group === true), this.crowdCutRead, this.crowdCutAt, Date.now());
    // 21b K3 (healFirst.ts noShieldPillarWanted, healFirstKnobs.noShieldPillar, the owner's word): no shield in the Nether, only
    // pillar-proof Nether strikers near: up a pillar out of their reach rather than the group's flight.
    const groupUp = danger.flee && !sealed && !sealedAround(bot) && Date.now() >= this.fleeQuietUntil ? this.noShieldPillarNow(hostiles, hittable, `a dangerous group near: ${dangerText(danger)}`) : null;
    if (groupUp === "look_again") return;
    if (groupUp) return groupUp;
    if (danger.flee && !sealed && !sealedAround(bot) && Date.now() >= this.fleeQuietUntil) {
      // 10m, the owner's word: from a wave, back the bot's own way first (its trail under the roof: its stair, its tunnel).
      const back = danger.wave ? this.retreatTrail() : null;
      this.crowdCutAt = null;
      this.crowdCutRead = null;
      // old3 (groupWater.ts, docs/phases/old3.md): from a crowd at hand where only the water leads away (z1n-s5's pillar in its pool),
      // 7d's flight through the water, as for the health's flight below, not the crowd's flight to its dead end's walls.
      if (groupWaterWanted(danger) && wetWayOut(bot, hostiles.filter((e) => e.distance <= ATTACKER_RANGE && !NO_MELEE.has(e.name)))) {
        return this.takeOver("flee", `${dangerText(danger)}, the way out through the water`, 40000, async (ctx) => `${await leaveByWater(ctx)}; ${await recover(ctx)}`);
      }
      // 90 s: the flight's 20, the walls' up to 40 where there is no way out, the hold in them.
      return this.takeOver("flee_group", dangerText(danger), 90000, async (ctx) => {
        // 10m4 (caveFlight.ts groupEnd, the owner's 161): 20a4's far-end read in this flight too (not the wave's): at a dead end with
        // the shooters between the bot and the way out, into the wall at its far end (19c's nook, else its walls where they close),
        // not back past them; nothing of either, the flight on as before.
        const digInAtEnd = (c: ActionContext, hits: number): Promise<string> => this.digIntoWall(c, hits, "a dead end, the shooters between the bot and the way out, below ground: at its far end, not back past them", false, true);
        // gap1 (gapKnobs.afterSkeletons; tobycm1 run 17: the wait after it stood its 15 s under two skeletons' arrows, 10 to 1.5):
        // the wait after the flight ends when a skeleton sees the bot, as the shooters' flight's does (8v), the tick at once.
        const text = await fleeGroup(ctx, { plain: danger.crowd !== undefined, ...(danger.wave ? { wave: { trail: back, rewind: this.rewind } } : {}), digIn: (c, hits) => this.digIntoWall(c, hits, `hit ${hits} times on the group's flight, a mob that strikes at hand, below ground`, false, false, true, true), ...(caveFlightKnobs.groupEnd && !danger.wave ? { digInAtEnd } : {}), afterSkeletons: gapKnobs.afterSkeletons });
        if (text.startsWith("no way out")) this.fleeQuietUntil = Date.now() + 10000;
        if (gapKnobs.afterSkeletons && / in sight again /.test(text)) {
          gapTrace("the group's flight's wait ended in a skeleton's sight");
          this.choreCutNow = true;
        }
        return text;
      });
    }
    // 17a (pillagers.ts pairFlight, the owner's word: "from two pillagers, without armour and shield, he simply flees out of
    // their sight"): two or more that see the bot, no armour and no shield, outside an outpost's zone (in one, leave_outpost
    // below as before): 13w's bare flight from them, on till out of their sight or beyond their shots' reach; not a fight.
    const pillagerPair = sealed || sealedAround(bot) || Date.now() < this.fleeQuietUntil ? null : this.pillagerPairNow(hostiles);
    if (pillagerPair && this.mayReact(pillagerPair.ids[0])) {
      const trail = this.retreatTrail();
      return this.takeOver("flee", pillagerPair.why, PAIR_FLIGHT_MS, async (ctx) => {
        bareFlightFrom.set(bot, new Set(pillagerPair.ids));
        try {
          return await flee(ctx, trail, this.rewind);
        } finally {
          bareFlightFrom.delete(bot);
        }
      }, pillagerPair.ids[0]);
    }
    // 8g (z2e-s8, the owner's word of 2026-11-23): a monster spawner of the overworld near (in its reach, in sight), no
    // dangerous group about (that one is run from first, above), at most one mob at hand: put out of action, mined with a
    // pickaxe or its room lit with torches, not fought beside (spawners.ts). Before any defend or chore there.
    // 16k (wardenFlight.ts): not with a warden known within 30 (choreHeld), nor the chores below.
    const spawnerJob = sealed || sealedAround(bot) || this.choreHeld("break_spawner") ? null : putOutWanted(bot, this.atHandCount(hostiles));
    if (spawnerJob) return this.takeOver("break_spawner", spawnerJob.why, PUT_OUT_MS, (ctx) => putOutSpawner(ctx, spawnerJob.spawner));
    // nest1 (nest.ts): in the reach of a nest of cave spider spawners: out of it.
    const nestLeave = sealed || sealedAround(bot) ? null : leaveNestWanted(bot);
    if (nestLeave) return this.takeOver("leave_nest", nestLeave.why, LEAVE_NEST_MS, (ctx) => leaveNest(ctx, nestLeave.nest));
    // 7q: in a pillager outpost with pillagers about (none at hand): out of it, not after them (outpost.ts); zone1: with none about too.
    const leaveWhy = sealed ? null : leaveWanted(bot, hostiles, bot.health <= fleeAt(bot, hostiles), Date.now(), () => undergroundAt(bot));
    if (leaveWhy) return this.takeOver("leave_outpost", leaveWhy, 45000, (ctx) => leaveOutpost(ctx, { low: () => bot.health <= fleeAt(bot), below: () => undergroundAt(bot) }));
    // zone1 (bastion.ts bastionLeaveWanted, the owner's word of 2026-12-08): in a bastion's zone, out of it at once, as from an outpost's.
    // old3b (bruteWalls.ts leaveCut, docs/phases/old3b.md): not begun with a brute within 6, and the walk out gives way to one that
    // comes within 6, its flight next (5j).
    const bruteNear = (): string | null => leaveCut(knownHostiles(bot, LEAVE_BRUTE_WITHIN));
    const bastionWhy = sealed || bruteNear() || wallsKeptFor(bot) ? null : bastionLeaveWanted(bot, hostiles, bot.health <= fleeAt(bot, hostiles));
    if (bastionWhy) return this.takeOver("leave_bastion", bastionWhy, BASTION_LEAVE_MS + 5000, (ctx) => leaveBastion(ctx, { low: () => bot.health <= fleeAt(bot), cut: bruteNear }));
    // 8w, the owner's word (ghastDodge.ts): a ghast's fireball on its way with no program running is stepped aside from,
    // as soon as it is seen coming, not met standing with the shield; no mob at hand (that one is fought). Beside a program
    // walking the shield stays down for it (shieldBeside); what the step finds no room for, the guard below meets.
    // 10v (the 7n drill since 10n's knockback): beside a program that stands (no walk) only where the shot's burst would push
    // the bot over a deadly edge (ghastDodge.ts shotPushesOffEdge); the cells aside whose own push is clear of the edge first.
    // 13o (z12g-s7, edgeStep.ts): the walk's bridge step and its tower hold the bot at its stand: beside them as beside a
    // program that stands (the answer only where the push carries the bot over a deadly edge, below).
    const edgeStep = this.host.busy && walkingNow(bot) ? edgeStepNow(bot) : null;
    // 30f (z30f, edgeStep.ts edgeStepKnobs.wedged, docs/phases/30f.md): the walk wedged at its stand (the plugin's path held, no
    // key, the bot still: nav.ts's watchdog's reading) is a program standing for this gate (its lines say so).
    const walkStands = edgeStep !== null || (this.host.busy && walkingNow(bot) && walkWedgedNow(bot));
    const ghastShotNow = (!this.host.busy || !walkingNow(bot) || walkStands) && !this.host.activity.fighting && !hostiles.some((e) => e.distance <= DEFEND_RANGE && !NO_MELEE.has(e.name) && hittable(e)) ? ghastShotToStepFrom(bot) : null;
    const shotEdgeAt = ghastShotNow && this.host.busy ? shotPushesOffEdge(bot, ghastShotNow) : null;
    const shotEdge = shotEdgeAt && edgeStep ? `${shotEdgeAt.replace(/^a program standing /, `${edgeStep}, `)}` : shotEdgeAt;
    // 10z (z10p-s3 at 156.17 min: mc.findFortress stood the bot 3.9 s on the end of its own bridge one block wide 11 over the
    // lava sea, the guard's shield took a fireball, its burst took the floor and pushed the bot off into the lava): with no
    // cell aside too, as between programs: ghast_away (back the way it came only where the push is clear, or out of its
    // sight), else the hit back where the burst takes the stand (shieldOrHitBack: the owner's "hit back only with no way
    // out"); the guard's shield takes no burst's push.
    // 12b (z11e-s1: a ghast 38 to 50 off fired every 3 s for 77 s; the step aside, ghast_away "out of its sight" three times
    // and out_of_fire twice never got the bot out of its sight for long, each burst set fire at its feet again, burned to
    // death): two or more of its bursts at the bot and two or more dodges from it within 20 s are 10h's "no way out"
    // (ghastPin.ts pinnedByGhast): the next fireball hit back (10h's swing), between programs and beside one that stands.
    const pinned = ghastShotNow ? pinnedByGhast(bot) : null;
    // 20c5 (shotSight.ts `heldWalk`, docs/phases/20c5.md, its follow-up): a shot whose turn was made inside the program (its look
    // round held), its fireball seen HELD_WALK_S or more before its burst, is answered as the line answered it between programs
    // (its program was cut for the turn there), not by 16q's hit back below.
    const heldWalk = !!ghastShotNow && this.host.busy && !shotEdge && !pinned && heldShotWalks(bot, ghastShotNow);
    const ghastShot = ghastShotNow && (!this.host.busy || shotEdge || pinned || heldWalk) ? ghastShotNow : null;
    if (ghastShot) {
      if (pinned) return this.takeOver("hit_back", `${ghastShot.why}; ${pinned}`, HIT_BACK_LIMIT_MS, (ctx) => hitBackWhenPinned(ctx, ghastShot));
      const aside = shotEdge ? { edge: true } : {};
      const why = shotEdge ? `${ghastShot.why}; ${shotEdge}` : heldWalk ? `${ghastShot.why}; the program's look round held for its shot: answered as between programs` : ghastShot.why;
      // 9t (z9p-s4): not the step aside again and again in the same few cells of the ghast's line, nor the shield where the
      // bot stands for want of a cell aside: on foot out of its sight (or back along the way it came), then the program on.
      const away = ghastAwayWanted(bot, ghastShot);
      if (away) {
        const trail = this.trail.slice();
        return this.takeOver("ghast_away", `${why}; ${away}`, GHAST_AWAY_MS, (ctx) => awayFromGhast(ctx, ghastShot, trail, aside));
      }
      return this.takeOver("step_aside", why, STEP_ASIDE_MS, (ctx) => stepAsideFromGhast(ctx, ghastShot, aside));
    }
    // 16q (docs/phases/16q.md, ghastShield.ts, the owner's word of 2026-12-02: no shield against a ghast's ball, it is hit back):
    // beside a program that stands, where the guard's shield met the shot before, 10h's swing (the shot answered).
    // Not walled in (the walls take it), nor beside the blaze cage (its own shield rule, 5w).
    if (ghastShotNow && !sealed && !sealedAround(bot) && cagePhase(bot) === null && hitBackBesideStanding({ busy: this.host.busy, walking: walkingNow(bot) && !walkStands, edge: !!shotEdge, pinned: !!pinned })) {
      return this.takeOver("hit_back", `${ghastShotNow.why}; beside a program standing: no shield for a ghast's fireball, hit back`, HIT_BACK_LIMIT_MS, (ctx) => hitBackWhenPinned(ctx, ghastShotNow));
    }
    // 24b2 (ghastDodge.ts lavaShotKnobs, docs/phases/24b2.md; z24e: a ghast in a lava lake fired every 3 s with its eyes under the
    // lava, its fireballs hidden in it until 0.2 to 0.3 s before each burst; four hits with no answer, the fifth pushed the bot into
    // the lava): with no seen shot to answer, a ghast's shot heard whose line to the bot runs through the lava, as a fireball coming
    // from the sound's place: the step aside or ghast_away as for a seen one between programs, beside a program that stands too
    // (where 16q hits back a seen one: the drill's first measurement, every heard shot so let pass hit the bot and its push slid it
    // back to the rim), and only where an answer that moves the bot is to be had (heardShotAnswer; none: nothing cut, the shot
    // noted); never the hit back nor 12b's pinned hit back (its ball is not seen).
    const heardShot = !ghastShotNow && (!this.host.busy || !walkingNow(bot) || walkStands) && !this.host.activity.fighting && !hostiles.some((e) => e.distance <= DEFEND_RANGE && !NO_MELEE.has(e.name) && hittable(e)) ? ghastShotHeardToStepFrom(bot) : null;
    if (heardShot) {
      const heardEdgeAt = this.host.busy ? shotPushesOffEdge(bot, heardShot) : null;
      const heardEdge = heardEdgeAt && edgeStep ? heardEdgeAt.replace(/^a program standing /, `${edgeStep}, `) : heardEdgeAt;
      const trail = this.trail.slice();
      const aside = heardEdge ? { edge: true } : {};
      const answer = heardShotAnswer(bot, heardShot, trail, aside);
      if (!answer) noteShotAnswered(bot, heardShot.key);
      else {
        const why = heardEdge ? `${heardShot.why}; ${heardEdge}` : heardShot.why;
        if (answer.kind === "aside") return this.takeOver("step_aside", why, STEP_ASIDE_MS, (ctx) => stepAsideFromGhast(ctx, heardShot, aside));
        return this.takeOver("ghast_away", `${why}; ${answer.why}`, GHAST_AWAY_MS, (ctx) => awayFromGhast(ctx, heardShot, trail, aside));
      }
    }
    // 13o, the owner's word (ghastBow.ts): a ghast the bot knows of, in range with the hit all but sure, shot with the bow (the
    // lock leaves the bow free against ghasts) from a stand its burst does not throw the bot off (a step to one within 3 where
    // its own does not pass); between programs and cutting a program (its walk, its wait). No fight, no mob at hand, not
    // sealed in, not in the cage, the hand free, the health over the flight's, no fireball due within the draw. One that
    // cannot be hit so: the program walks on (8w).
    if (!sealed && !this.host.activity.fighting && Date.now() >= this.ghastBowQuietUntil && bot.health > fleeAt(bot) && cagePhase(bot) === null && !(this.handLock ??= this.host.context(new AbortController().signal).hand).locked && !bot.targetDigBlock && !hostiles.some((e) => e.distance <= DEFEND_RANGE && !NO_MELEE.has(e.name) && hittable(e))) {
      const ghastBow = ghastToShoot(bot, (e) => mobKnown(bot, e));
      if (ghastBow && this.mayReact(ghastBow.id)) {
        return this.takeOver("shoot_ghast", ghastBow.why, SHOOT_GHAST_MS, async (ctx) => {
          try {
            return await shootGhast(ctx, ghastBow);
          } finally {
            this.ghastBowQuietUntil = Date.now() + GHAST_BOW_QUIET_MS;
          }
        }, ghastBow.id);
      }
    }
    // 8v: skeletons only (shooterFight.ts): the flight at once at low health or from more than a few, else the cycle.
    if (shooters8v?.answer === "flee" && !sealedAround(bot) && Date.now() >= this.fleeQuietUntil && this.mayReact(shooters8v.id)) return this.runFromShooters(shooters8v.why, shooters8v.id);
    // 10v (the knock drill's side): no shield, on a stand where a skeleton's arrow in sight carries the bot over a deadly
    // edge (a bridge one block wide over the lava, the skeleton to its side: one arrow about a block across): off it back
    // the way it came before the shots (take_cover's offTheEdgeFirst), the cover from there. With a shield the guard raises
    // it at the draw (a blocked arrow pushes nothing); once in EDGE_BACK_QUIET_MS.
    const edgeShooter = !sealed && !this.host.activity.fighting && !carriesShield(bot) && bot.entity.onGround && Date.now() >= this.edgeBackQuietUntil ? this.shooterAtEdge() : null;
    if (edgeShooter && this.mayReact(edgeShooter.id)) {
      this.edgeBackQuietUntil = Date.now() + EDGE_BACK_QUIET_MS;
      const trail = this.trail.slice();
      return this.takeOver("take_cover", edgeShooter.why, 12000, (ctx) => takeCover(ctx, edgeShooter.id, trail), edgeShooter.id);
    }
    if (shooters8v?.answer === "fight" && this.mayReact(shooters8v.id)) {
      // 9z (z9v-s6, the owner's word): not the cycle again at skeletons it found out of reach on foot while the bot stays
      // out of their reach (shooterFight.ts OutOfReach): once out of the nearest one's sight (take_cover, 7b's answer to a
      // shooter not to be gone after: out of its sight, a wall of carried blocks, else back the way it came, the shield
      // beside it), then the program has the bot, the shield beside it (shieldBeside).
      // 12m: the ones the bot knows of (mobKnown.ts).
      const away = this.outOfReach.all(skeletonsAbout(bot, (e) => entityInSight(bot, e) && mobKnown(bot, e), this.cycleKindsNow()));
      if (away && !away.covered) {
        away.covered = true;
        const trail = this.trail.slice();
        const e = bot.entities[away.id];
        const off = e?.position ? Math.round(e.position.distanceTo(bot.entity.position) * 10) / 10 : "?";
        return this.takeOver("take_cover", `${e?.name ?? "skeleton"} ${off} blocks away ${OUT_OF_REACH} (${away.why}): out of its sight, not stood at`, 10000, (ctx) => takeCover(ctx, away.id, trail, away.noWay ? SKELETON_EYES : undefined), away.id);
      }
      // 8v3 (shooterFight.ts cycleStartKnobs, docs/phases/8v3.md): the start reads the others as the cycle's stop below does (its
      // list, its reading: one in the sword's reach or in sight within OTHERS_NEAR); with one, the cycle would end at its first look
      // ("the other rules now"; 19e3's p1c-1: a blaze in sight 5 off out of reach, 42 starts, 33 cuts of the walk): not started,
      // the tick's other rules go on.
      const skeletonName = bot.entities[shooters8v.id]?.name ?? "skeleton";
      // 8v4 (shooterFight.ts besideBlazeKnobs.cycle, docs/phases/8v4.md; the owner's 186): and while a blaze within OTHERS_NEAR is
      // known to the reflexes though out of sight now (seen a moment ago, its fireball came): from behind a cover the cycle's kill
      // phase stepped into its line and the stop ended it (8v3's wait case).
      const held = away ? null : ((cycleStartKnobs.agree ? cycleHeld(this.othersNear(this.stopHostiles(), this.cycleKindsNow()), skeletonName) : null) ?? cycleHeldByBlaze(this.blazesBeside(), skeletonName));
      if (held) this.noteCycleHeld(shooters8v.id, held);
      if (!away && !held) {
        const weapon = chooseWeapon(bot);
        return this.takeOver("fight_shooters", shooters8v.why, SHOOTER_FIGHT_MS + 5000, async (ctx) => {
          const text = await fightShooters(ctx, {
            weapon,
            seen: (e) => entityInSight(bot, e),
            stop: () => {
              const now = this.shooterAnswerNow(this.stopHostiles(), undefined, true, true);
              if (now?.answer === "fight") return null;
              if (now) return `${now.answer}: ${now.why}`;
              // 17c2 (parched.ts weakFlees): weakened so in the cycle (an arrow through in its kill phase): no fight on, the flight next.
              if (weakFlees(weapon, weaknessOf(bot))) return `${weakWordsOf(bot, weapon)}: no fight, away from them`;
              return skeletonsAbout(bot, (e) => entityInSight(bot, e), this.cycleKindsNow()).length === 0 ? "none in sight any more" : "the other rules now (another mob near, or no sword or shield)";
            },
            maxMs: SHOOTER_FIGHT_MS,
            outOfReach: (e, why, noWay) => this.outOfReach.note(e, why, noWay),
            kinds: this.cycleKindsNow()
          });
          // 9z: out of its sight at the next tick, no quiet half second between (react's finally). 17c2: the flight after the Weakness so.
          if (text.startsWith(OUT_OF_REACH) || text.startsWith("weakened")) this.choreCutNow = true;
          return text;
        }, shooters8v.id);
      }
    }
    // 11y (z11c-s2r2, blazeRim.ts): a blaze in sight, the bot where its fireball's open hit carries it over a deadly edge, a
    // stand within 2 where it does not: a step there by the keys, facing it with the shield up (a hit that grazes the body is
    // not blocked by a shield up and facing it: the drill's stand); between programs or beside one that stands, no fight, none
    // at hand. With no such stand the rim watch's shield (the guard below, its ranges farther).
    const rimStep = this.rimStepNow(hostiles, hittable, sealed);
    // chk3: the crowd's break-off read once a tick, for the guard's way and the branch itself.
    let crowdRead: CrowdBreakOff | null | undefined;
    const crowdNow = (): CrowdBreakOff | null => (crowdRead === undefined ? (crowdRead = this.crowdBreakOffNow(hostiles, sealed)) : crowdRead);
    if (rimStep) {
      this.rimStepQuietUntil = Date.now() + RIM_STEP_QUIET_MS;
      // 15l: the step with the shield up at a fifth of the pace (edge.ts blazeRimStepMs): the hold outlives its longest.
      return this.takeOver("off_blaze_rim", rimStep.why, Math.max(RIM_STEP_HOLD_MS, blazeRimStepMs() + 1500), (ctx) => stepOffBlazeRim(ctx, rimStep.blaze, rimStep.cell), rimStep.blaze);
    }
    // A projectile coming at the bot, or a bow drawn at it, a shield carried: raised towards it, as a
    // player does (5j, shield.ts, the one rule by mob kind: 0 of 9 blaze fireballs hit with it, 4 of 9
    // without; an arrow is too fast to see coming, so the skeleton's draw is the sign). Not
    // while the bot fights or draws the bow, nor with a mob at hand (that one is fought).
    if (carriesShield(bot) && !this.host.activity.fighting && !bot.usingHeldItem) {
      // In the off hand before the first burst: equipping and raising in the burst cost the first hits.
      // 5r: for a mob that strikes too (5u's wither drills: no shield in the off hand all the drill long,
      // the walls and the flight never put it there).
      // 6j: a creeper within 10 too (its fuse leaves no time for the swap).
      if (!shieldInOffHand(bot) && !this.equippingShield && Object.values(bot.entities).some((e) => e.position && ((e.name === "creeper" && e.position.distanceTo(bot.entity.position) <= 10) || (e.position.distanceTo(bot.entity.position) <= GUARD_RANGE + 8 && (shieldKind(e as never) === "projectile" || shieldKind(e as never) === "melee"))))) {
        this.equippingShield = true;
        void readyShield(bot)
          .catch(() => false)
          .finally(() => {
            this.equippingShield = false;
          });
      }
      // 12m: a bow drawn or a burst due only from a mob the bot knows of (mobKnown.ts); a projectile in flight as before.
      // 14f: between the fortress tour's calls a shot in flight only, no blaze's burst due (fortressTour.ts shotsOnly).
      const bursts = !tourShotsOnly(bot);
      const coming = shotComing(bot, bursts, (e) => mobKnown(bot, e));
      // At hand: one the defend reflex fights (5x: a blaze hovering 3 off out of the sword's reach held
      // the guard back, and nothing fought it either, while its burst came).
      const atHand = hostiles.some((e) => e.distance <= DEFEND_RANGE && !NO_MELEE.has(e.name) && hittable(e));
      // chk3 (crowdFirst.ts): not while the crowd's break-off below holds: its walls hold off every shooter's fire.
      if (coming && !atHand && !guardGivesWay(crowdNow() !== null)) {
        const distance = Math.round(coming.position.distanceTo(bot.entity.position) * 10) / 10;
        // 20c3: a blaze's shot heard out of the view (farBlaze.ts shotHeard), turned to.
        // 20c4: an arrow's shot heard (shotSight.ts arrowShotHeard), turned to as well.
        const said = isProjectile(coming) ? `${coming.name} coming at the bot from ${distance} blocks` : coming.name === "blaze" && shotHeardFrom(bot, coming.id) ? `a blaze's shot heard from ${distance} blocks` : heardShotFrom(bot, coming) ? `a ${coming.name}'s shot heard from ${distance} blocks` : coming.name === "blaze" ? `a blaze's burst due from ${distance} blocks` : `${coming.name} drawing at the bot from ${distance} blocks`;
        // 11y: what the rim watch made it look for, said so.
        const why = this.rimWhy && rimWatched(bot) && (coming.name === "blaze" || coming.name === "small_fireball") ? `${said}; ${this.rimWhy}` : said;
        if (!this.host.busy) return this.takeOver("guard", why, 8000, (ctx) => guardWithShield(ctx, undefined, undefined, bursts));
      }
    }
    // Beside a program, standing or walking (5l; before, only beside one that stood still): not
    // stopped, its shield up while a shot comes (shieldBeside). Its digging, building, shooting or
    // eating holds the hand and goes first.
    if (this.host.busy) this.shieldBeside();
    // Health falling fast among two or more shooters in sight: walled in before the health is low (5l:
    // in the 5j review runs the health fell 5 to 11 between two 5 s states among 4 to 9 blazes; in the
    // server test with five blazes kept coming a break-off at 11 left too little for the walls). On
    // real loss only (5n, the owner's note): 5l's rule (16 or less, alight or just hit, three in sight)
    // walled the bot in at health 16 with nothing lost in the 10 s before (4 of the 30 break-offs of
    // the runs H to M), at a spawner again and again, a new set of walls each time. Low health and the
    // fire are the low-health branch's below (from 8, and 12 alight). Through the hand-back ledger.
    // chk3: the reading itself is crowdBreakOffNow's (the guard above asks it too).
    const breakOff = crowdNow();
    if (breakOff) {
      const { crowd, walking, lost } = breakOff;
      const why = `health ${Math.round(bot.health)}/20, ${lost} lost in ${FAST_LOSS_MS / 1000} s${onFire(bot.entity) ? ", on fire" : ""}, ${crowd.length} shooters in sight`;
      if (walking) return this.runFromShooters(why, crowd[0].id);
      // 10e, the owner's word (2026-11-25, z9x-s6: cut by "standing in fire" 2.4 s in with no block placed; the next one's
      // first block after 5.7 s of the sword at the blazes at hand and a shot's wait): among many blazes the walls first,
      // not cut by a fire at the feet, no fight at a blaze between the blocks (one in a wall's cell hit out of it with the
      // block, 8n), no wait for a shot to pass before a click, the fire punched out once they stand (wallFire.ts).
      if (manyBlazes(crowd)) return this.wallsThroughFireOff(why, crowd[0].id);
      return this.takeOver("break_off", why, 45000, (ctx) => bunker(ctx), crowd[0].id);
    }
    // 6t, the bare night respawn (respawnNight.ts): within two minutes of a respawn, at night at the surface
    // with nothing (no weapon, no armour, no sword's makings), a spider near or a skeleton in sight: into a
    // hole dug by hand for the moment, sealed, as a player does; a flight does not shake either. After the
    // group's flight (the owner's flee-first), before the low-health flight and the unarmed one.
    // 7y (z1y-s1, the run's start with nothing): any bot with nothing, any mob that walks within 16; the hole with a
    // roof, else a pillar out of their reach (bareNightIn), held until the day as the low hold is (lowDigIn).
    const sinceRespawnMs = !sealed && !armed && care.night ? sinceRespawn(bot) : null;
    if (!sealed && !armed && care.night && hostiles.length > 0 && bot.health >= DIG_IN_MIN_HEALTH && Date.now() >= this.digInQuietUntil) {
      const fresh = freshRespawn(sinceRespawnMs);
      const digWhy = judgeDigIn({
        sinceRespawnMs,
        night: care.night,
        armour: care.armour,
        armed,
        makings: armingPlan(bot) !== null,
        sealed,
        digIns: digInsSinceRespawn(bot),
        tonight: sheltersTonight(bot),
        hostiles: hostiles.map((e) => ({ name: e.name, distance: e.distance, inSight: inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position) }))
      });
      if (digWhy) {
        // 9l: a pocket's digs and its climb out at day (sandPocket.ts) beyond the hold, when not fresh.
        return this.takeOver("dig_in", digWhy, (fresh ? HOLE_HOLD_MS : LOW_HOLD_MS + POCKET_SLACK_MS) + LOW_HOLD_SLACK_MS, async (ctx) => {
          this.lowDigIn = !fresh;
          try {
            return await bareNightIn(ctx, { fresh, gain: (c, safe) => flee(c, this.retreatTrail(), this.rewind, safe) });
          } catch (error) {
            // No ground for it here, or the dig went wrong: the flight, and no new try for a while.
            this.digInQuietUntil = Date.now() + 20000;
            throw error;
          } finally {
            this.lowDigIn = false;
          }
        });
      }
    }
    // 9l (z9c-s1, z9f-s6: a desert's bare night, sand that roofs no hole, the pillar shot at, the flights shot at; respawnNight.ts
    // judgeEarlyPocket, sandPocket.ts): at night at the surface with nothing, no mob within 16 and none that could follow it
    // down within the pocket's lead: a pocket under the sandstone now, before the mobs are on it, sealed and held until the
    // day as 7y's hole. Not where a hole with a roof is near (7y's, when a mob comes).
    // peace1 (peace.ts, the owner's word): not on peaceful, where no mob comes (Toby's settlement run: 659.9 s, under the sand).
    if (!sealed && !armed && care.night && care.armour === "none" && hostiles.length === 0 && bot.health >= DIG_IN_MIN_HEALTH && Date.now() >= this.digInQuietUntil && Date.now() >= this.earlyPocketAt && !peacefulNow(bot)) {
      this.earlyPocketAt = Date.now() + EARLY_POCKET_EVERY_MS;
      const earlyWhy = earlyPocketWhy(bot, { night: care.night, armour: care.armour, armed, makings: armingPlan(bot) !== null, sealed });
      if (earlyWhy) {
        return this.takeOver("dig_in", earlyWhy, LOW_HOLD_MS + POCKET_SLACK_MS + LOW_HOLD_SLACK_MS, async (ctx) => {
          this.lowDigIn = true;
          try {
            return await bareNightIn(ctx, { early: true, gain: (c, safe) => flee(c, this.retreatTrail(), this.rewind, safe) });
          } catch (error) {
            this.digInQuietUntil = Date.now() + 20000;
            throw error;
          } finally {
            this.lowDigIn = false;
          }
        });
      }
    }
    // 8i (z2g-s3, witch.ts): a witch that throws at the bot (in sight within 16). Its potions go through armour and the
    // shield, it follows what it sees within 16 (swift after one beyond 11), and the flights below ended at 14 from the
    // nearest and their rest stood wherever they ended (the run's: 11 s 8 off it, in its sight). So, after the group's
    // flight (flee-first), the creeper's, the water's and the holes: one alone killed with the health and a weapon for it
    // (fightWitch's close chase: 5 to 6 s, its throws few while it drinks); else at night at the surface with a pickaxe
    // (the owner's night rule: the work goes on below) out of its sight down a shaft with a block over the head
    // (nightBelow.ts goBelow, no flight first for it); else out of its throw and its sight by the flight (on while one
    // sees the bot within 18; no rest in its sight). A mob at hand beside it is the defend's (or the low-health
    // flight's) first.
    // 12m: a witch the bot knows of (mobKnown.ts), and of the witches about only those.
    const witch = this.witchThrowingKnown();
    if (witch && !sealedAround(bot) && this.mayReact(witch.id)) {
      const witchState = {
        witches: knownOnly(bot, witchesAbout(bot)).map((w) => ({ id: w.id, distance: w.distance, seen: w.seen })),
        others: hostiles.filter((e) => e.name !== "witch" && e.distance <= 10 && !LEFT_TO_THE_PROGRAM.has(e.name) && hittable(e)).map((e) => ({ name: e.name, distance: e.distance, kind: alwaysFled(e.name) ? "always_flee" : shieldKind((bot.entities[e.id] ?? e) as never) })),
        health: bot.health - poisonToCome(bot, Date.now(), WITCH_FIGHT_SPAN_MS, true),
        weapon: chooseWeapon(bot)
      };
      const first = witchAnswer(witchState, { fight: witchKnobs.fight });
      // 9e, the owner's word (2026-11-24: witches walked round where that can be): the fight only where no way round it is
      // left: no cell out of its sight the bot can walk to without passing it (witchWayRound), or the flights from it
      // lately did not shake it (WITCH_FLIGHTS_TO_FIGHT within WITCH_FLIGHTS_MS).
      // 10r, the owner's word (2026-11-26, "Yes, fight at once when near"; witchKnobs.closeFight): one already within
      // WITCH_CLOSE and in the sword's reach of a bot in the full kit, no other hostile within 10: fought at once (8i's own
      // conditions, its health floor among them, hold before; witchAnswer).
      const witchEntity = bot.entities[witch.id];
      const close = witchKnobs.closeFight && witch.distance <= WITCH_CLOSE && witchState.others.length === 0 && closeFightGear(careGearOf(bot)) && !!witchEntity && entityInReach(bot, witchEntity).ok;
      const answer = first?.answer === "fight" && witchWaysKnobs.round ? witchAnswer({ ...witchState, round: true, wayRound: close ? undefined : witchWayRound(bot, witch.id), fledFromIt: this.witchFlightsFrom(witch.id), close }, { fight: witchKnobs.fight }) : first;
      if (answer?.answer === "fight") {
        // 18e (weakNoHarmWalls): weakened so that the hit does no damage, the walls where they close, not the fight.
        return this.weakNoHarmWalls(answer.why, { id: answer.id, name: "witch" }) ?? this.takeOver("fight_witch", answer.why, WITCH_FIGHT_MS + 5000, (ctx) => fightWitch(ctx, answer.id), answer.id);
      }
      const trail = this.retreatTrail();
      const atHand = hostiles.some((e) => e.name !== "witch" && e.distance <= MELEE_AT_HAND);
      const below = answer?.answer === "away" && witchKnobs.below && care.night && !atHand && Date.now() >= this.witchBelowAgainAt && bot.inventory.items().some((i) => i.name.endsWith("_pickaxe"));
      if (below) {
        return this.takeOver("go_below", `${answer.why}; at night at the surface: below, out of its sight`, GO_BELOW_MS, async (ctx) => {
          const text = await goBelow(ctx, { flee: (c) => flee(c, trail, this.rewind), unled: WITCHES, cause: "a witch in sight: its potions go through armour and the shield, and it follows what it sees within 16" });
          if (/ over the head: out of their reach/.test(text)) return text;
          // No shaft here (water, sand, a cave under it): not again for a while, the flight now.
          this.witchBelowAgainAt = Date.now() + 30000;
          // witch1 (unnamedHarm.ts, docs/phases/witch1.md; tobycm10's run 12): the witch that came down after the bot into its shaft
          // stands in its walled cell, and this flight stood still twice there; cell1's rule as in the low-health flight
          // (fleeOrCellFoe, ownCellFight; its potions count as its attack): not begun, or cut, with walls round the bot and the
          // witch harming it in its own cell, and that witch fought where the bot stands.
          if (unnamedHarmKnobs.on) {
            const from = bot.entity.position.clone();
            const fled = await fleeOrCellFoe(ctx, (c) => flee(c, trail, this.rewind));
            const inCell = await ownCellFight(ctx, null, from);
            return `${text}; ${inCell ? `${fled}; ${inCell}` : fled}; ${await recover(ctx)}`;
          }
          return `${text}; ${await flee(ctx, trail, this.rewind)}; ${await recover(ctx)}`;
        }, witch.id);
      }
      if (answer?.answer === "away") {
        this.noteWitchFlight(witch.id);
        return this.takeOver("flee", answer.why, WITCH_FLIGHT_MS + RECOVER_MS + 5000, async (ctx) => `${await flee(ctx, trail, this.rewind)}; ${await recover(ctx)}`, witch.id);
      }
    }
    // 13q (z12c-s7): walled in (the eight cells) with a blaze about and the cell over the head open: the roof up as the walls'
    // own (roofUp: a jump's block on a wall's top first where nothing holds a roof), not only in a break-off's walls (the
    // drill: at health 15 the hold was the defend's at the blazes, the walls' build never came again, two fireballs over the
    // top took 15 to 0). At most every ROOF_UP_EVERY_MS.
    // 13q's review (fix rep 2 on server 3: no roof_up in 33 s, dead): not while a shot comes or is due (the guard's shield
    // first) nor the jump then (roofUpHeldBy, jumpHeldBy); what holds it said as a walls note (on a change, else every
    // ROOF_HELD_NOTE_MS).
    // 19e3 (spawnerWalk.ts wallsOut, docs/phases/19e3.md): not while the walk out digs its way out of the walls by a blaze
    // spawner, healed (the drill's smoke: 31 roof_ups at health 20 in 325 s, each cutting the walk to the portal).
    if (roofKnobs.blazes && !sealed && sealedAround(bot) && Date.now() >= this.roofUpAt && blazesAbout(bot) && !!wallBlock(bot) && !this.wallsLeftToTheWalk()) {
      const feet = bot.entity.position.floored();
      const step = jumpRoofPlanOf(bot, feet);
      const roof = step ? null : roofPlanOf(bot, feet);
      const held = roofUpHeldBy(bot, feet, step, roof);
      if (!held) {
        this.roofUpAt = Date.now() + ROOF_UP_EVERY_MS;
        this.roofHeld = { why: "", at: 0 };
        return this.takeOver("roof_up", `walled in with a blaze about, the cell over the head open${step ? ": a block on a wall's top in a jump first" : ""}`, 4000, (ctx) => roofUp(ctx));
      }
      const kind = held.replace(/[\d.]+/g, "#");
      if (kind !== this.roofHeld.why || Date.now() - this.roofHeld.at >= ROOF_HELD_NOTE_MS) {
        this.roofHeld = { why: kind, at: Date.now() };
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("walls", `at (${feet.x}, ${feet.y}, ${feet.z}): roof_up held: ${held}`);
      }
    }
    // Shot at low health from beyond 8 (a skeleton 10 blocks off): hidden from too, not walked to.
    // Before 5f the defend reflex went for it at health 2 to 4 (n3, 5e R336: shot dead twice so).
    // Burning, the shooter that lit the bot counts 8 s (5x: in the merged tree's medium level a program
    // drew the bow at a wither skeleton for 38 s while the blazes' fire took the bot from 12 to 0; the
    // fire's own ticks name no attacker, so 3 s after the last fireball no reflex acted).
    const shotWithin = onFire(bot.entity) ? BURNING_SHOT_MS : 3000;
    const shotFromAfar = wasHit && hitBy && Date.now() - hitBy.t < shotWithin ? hostiles.find((e) => e.id === hitBy.id && SHOOTERS.has(e.name) && e.distance <= RANGED_ATTACKER_RANGE) : undefined;
    // 16v (burnMeal.ts, docs/phases/16v.md; z16a-s1r: out of the lava at 13, food 15, burning; no meal in its last 11 s, the
    // walls first, burned 5.5 to 0 at the rim): between programs, burning where the fire's hurt to come reaches the health, the
    // meal that heals first (5x's eat_burning), before the low-health answers below; not with a mob in the sword's reach
    // (fought first, 6a). Beside a program 5x's rule as it was (below: at 8 or under, a program holding the hand).
    // 17j (burnMeal.ts lavaBurnKnobs, docs/phases/17j.md; z17a-s1: out of the lava at 9.4, food 20 with no saturation, burned
    // to death in 12 s; the owner's word): with dangerous mobs about while it burns after the lava and is low (the low-health
    // branch's own trigger below), walled in where the walls can close (bunker: its meal first while no mob is in the sword's
    // reach, then the walls, the wait in them until the fire is out and the health back); else the bar kept full after the
    // lava, the most saturating food, between programs and beside one (the program cut for it). With lavaBurnKnobs.first the
    // walls came above already (here only with it off: the first measure's place).
    const lavaWalls = lavaBurnKnobs.first ? null : this.lavaWallsNow(nearest, hostiles, shotFromAfar, sealed);
    if (lavaWalls && this.mayReact(lavaWalls.id)) {
      this.lavaWallsAgain = Date.now() + LAVA_WALLS_AGAIN_MS;
      return this.takeOver("break_off", lavaWalls.why, 45000, (ctx) => bunker(ctx, { wallsFirst: true }), lavaWalls.id);
    }
    const burnMeal = this.burnMealFirst(this.host.busy);
    if (burnMeal) {
      this.burnFirstAgain = Date.now() + BURN_FIRST_AGAIN_MS;
      return this.takeOver("eat_burning", burnMeal, 8000, async (ctx) => {
        const r = await eat(ctx, chooseFood(bot, false, "saturation") ?? undefined);
        return `ate ${r.ate}, hunger bar now ${r.food}/20`;
      });
    }
    // 20e3 (pickaxeFight.ts, docs/phases/20e3.md, the owner's word on 20e2's question 4): no weapon and none to be made, a pickaxe
    // carried, only cave spiders about (or melee mobs in a mineshaft corridor), no creeper and no shooter seeing the bot: 7r's
    // stand with the pickaxe where the bot stands, not the low-health branch's flight nor the bare flight below (z20a-s1's place:
    // both into the corridor's dead ends, bitten there standing); while none of them can hurt the bot yet, neither flight.
    const pickRead = pickaxeFightKnobs.stand && nearest && !armed ? this.pickaxeReadNow(hostiles, hittable) : null;
    const pickStand = pickRead && typeof pickRead !== "string" ? pickRead : null;
    const pickWait = pickRead === NONE_COMING;
    if (nearest && !pickWait && bot.health <= fleeAt(bot, hostiles) && (nearest.distance <= ATTACKER_RANGE || shotFromAfar)) {
      const why = `health ${Math.round(bot.health)}/20 with ${nearest.name} ${nearest.distance} blocks away`;
      // A blaze at arm's length is no shooter to hide from: it follows round the corner and its fire
      // burns on. With a weapon the fight is the way out (5f: 5 of 9 blaze deaths in the n3 runs were
      // take_cover at health 5 or less with the blaze 0.6 to 3.4 blocks off, "still in its sight").
      // Also when a program is fighting already (a reflex that acts is not here): before, its fight
      // was cut by the cover reflex (5f, r1 R147: a program's attack at a blaze spawner, at
      // health 8 with a blaze 2.1 blocks off, cut for take_cover; dead 25 s later).
      // A skeleton at arm's length the same (5i: in r1 run 3, 11 of 17 take_covers from a skeleton had
      // it within 3 blocks, "still in its sight", and 4 deaths were arrows; cover is out of the
      // sight of one 10 blocks off, not of one beside the bot).
      // A wither skeleton at arm's length too (5j): run from, it follows and hits on (5f: 6 of 8 of
      // its deaths in n3 came after a flight; 5i's n3 07-34 fled from one 0.4 blocks off and died).
      // Burning, or among two or more shooters in sight, at low health: break off, as a player does
      // (5l): every blaze death with the kit in the 5j review runs came with 4 to 9 blazes round and
      // the bot alight at health 11 to 12, fighting on (fight_close, defend, shoot_back), or in
      // take_cover out of one blaze's sight and in another's. Walled in where it stands with carried
      // blocks, it eats and waits the fire out (no water in the Nether); see bunker().
      const shooters = hostiles.filter((e) => (NOT_CHASED.has(e.name) || SHOOTERS.has(e.name)) && e.distance <= 16 && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
      // Walled in already (a break-off's walls, a stand's), shooters about: held there, not run out
      // of the walls (5l: the server test's flight out of its walls at health 11, two fireballs).
      // Not again within 30 s of one that did not heal the bot (no food, say): the program then has
      // the bot (5l's second n3 run: held at health 2.5 for 3 minutes, every program cut at once).
      const walledShooter = sealedAround(bot) ? hostiles.find((e) => (NOT_CHASED.has(e.name) || SHOOTERS.has(e.name)) && e.distance <= 16) : undefined;
      const heldInVain = this.lastHold && Date.now() - this.lastHold.at < 30000 && bot.health < this.lastHold.health + 2;
      if (walledShooter && !heldInVain && this.mayReact(walledShooter.id)) {
        const health = bot.health;
        return this.takeOver("break_off", `${why}, walled in, ${walledShooter.name} about`, 45000, async (ctx) => {
          try {
            return await bunker(ctx);
          } finally {
            this.lastHold = bot.health < health + 2 ? { at: Date.now(), health: bot.health } : null;
          }
        }, walledShooter.id);
      }
      // 6x: from shooters that walk, the flight (walkingCrowd) where there is a way out, as at the fast loss above.
      const walkingOff = walkingCrowd(shooters) && Date.now() >= this.fleeQuietUntil && !shutInBy(bot, shooters);
      if (shooters.length > 0 && (onFire(bot.entity) || shooters.length >= 2) && (walkingOff || (carriedWallBlocks(bot) >= BUNKER_BLOCKS && wallsCanGoUp(bot, "shots"))) && !sealedAround(bot) && this.mayReact(shooters[0].id)) {
        const whyOff = `${why}${onFire(bot.entity) ? ", on fire" : ""}, ${shooters.length} shooter${shooters.length === 1 ? "" : "s"} in sight`;
        if (walkingOff) return this.runFromShooters(whyOff, shooters[0].id);
        // 10e, the coordinator's addition to the owner's word (the round's server test: this break-off first among 9 blazes,
        // "health 12/20 with blaze 1.2 blocks away, on fire, 9 shooters in sight", cut by the fire 1 s in, dead 8 s later):
        // among many blazes the same walls as the crowd break-off's.
        if (manyBlazes(shooters)) return this.wallsThroughFireOff(whyOff, shooters[0].id);
        return this.takeOver("break_off", whyOff, 45000, (ctx) => bunker(ctx), shooters[0].id);
      }
      // pig1 (piglinPair.ts piglinToStand, tobycm1 run 42): in the piglin group the full kit fights, a piglin with a sword near
      // stood against with the shield: no walls (it is at the bot before they close), no flight (it keeps pace).
      const pigStand = this.piglinStandNow(hittable);
      if (pigStand && this.mayReact(pigStand.id)) return this.takeOver("fight_close", `${why}: ${pigStand.why}`, LONE_FAST_MS, (ctx) => standAgainst(ctx, pigStand.id, LONE_FAST_MS - 2000), pigStand.id);
      // wolf1b (wolfPack.ts, the owner's word of 2026-12-16): wolves alone about the bot, angry at it: one fought where it stands with
      // any sword, at low health too, before 21b's walls or pillar and the flight (a wolf outruns it: local-tobycm10 run 02); more
      // of them up a pillar 2 over their floor and fought from its top, never the walls.
      const wolves = this.wolvesLowNow(why, hostiles, hittable);
      if (wolves) return wolves;
      // 7l (z1s-s1, 40.4 min: at health 8 the flight from one spider, which follows a flight and climbs, bit the bot
      // from 8 to 0 as it ran): one fast mob that strikes, alone, an iron sword or better carried (loneFast.ts: a spider,
      // a cave spider, a wolf, a baby zombie): stood against with the shield rule; the flight for groups and the badly armed.
      const loneFast = loneFastAbout(bot, hostiles, hittable, (e) => SHOOTERS.has(e.name) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
      if (loneFast && this.mayReact(loneFast.id)) {
        // 18e (weakNoHarmWalls): weakened so that the hit does no damage, the walls where they close, not the stand.
        // 21b (lowNoMelee): a pillar or the roofed walls where they can be had, not the stand.
        return this.lowNoMelee(`${why}: a lone ${loneFast.name} outruns a flight`, loneFast, hostiles) ?? this.weakNoHarmWalls(`${why}: a lone ${loneFast.name} outruns a flight`, loneFast) ?? this.takeOver("fight_close", `${why}: a lone ${loneFast.name} outruns a flight, stood against with the shield`, LONE_FAST_MS, (ctx) => standAgainst(ctx, loneFast.id, LONE_FAST_MS - 2000), loneFast.id);
      }
      // 7r (z1u-open-s7, the owner's word): well geared, up to two spiders (one slow mob beside them at most) at a health the fight still wins (spiderPair.ts).
      const pairLow = spiderPairAbout(bot, hostiles, hittable, (e) => SHOOTERS.has(e.name) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
      // 18e (weakNoHarmWalls): weakened so that the hit does no damage, the walls where they close, not the stand.
      // 21b (lowNoMelee): a pillar or the roofed walls where they can be had, not the stand.
      if (typeof pairLow !== "string" && this.mayReact(pairLow.spiders[0].id)) return this.lowNoMelee(`${why}: ${pairLow.why}`, pairLow.spiders[0], hostiles) ?? this.weakNoHarmWalls(`${why}: ${pairLow.why}`, pairLow.spiders[0]) ?? this.takeOver("fight_close", `${why}: ${pairLow.why}`, PAIR_STAND_MS + 2000, (ctx) => standAgainstPair(ctx), pairLow.spiders[0].id);
      // 20e3 (pickaxeFight.ts): with no sword and none to be made, the same stand with the pickaxe, at any health.
      // 21b (lowNoMelee): a pillar or the roofed walls where they can be had, not the pickaxe's stand.
      if (pickStand && this.mayReact(pickStand.foes[0].id)) return this.lowNoMelee(`${why}: ${pickStand.why}`, pickStand.foes[0], hostiles) ?? this.pickaxeStand(`${why}: ${pickStand.why}`, pickStand);
      // 8o (z4f-s6: at 11 in a one-wide tunnel the pillar's step was refused five times for the silverfish in the bot's
      // cell, no blow at them, 11.4 to 0): silverfish at hand and nothing else near, a weapon carried: fought on, not walled,
      // pillared or run from (silverfish.ts).
      const silverfish = silverfishToFight(hostiles, chooseWeapon(bot), hittable, (e) => SHOOTERS.has(e.name) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position), wasHit && hitBy && Date.now() - hitBy.t < 3000 ? hitBy.id : null);
      if (silverfish && this.mayReact(silverfish.id)) return this.takeOver("fight_close", `${why}: silverfish, fought on (no wall, pillar or flight keeps them off)`, SILVERFISH_FIGHT_MS + 2000, (ctx) => fightSilverfish(ctx, silverfish.id), silverfish.id);
      // A shooter only while the sword reaches it (5l: at health 11 fight_close took a blaze 3.4 off,
      // hovering out of reach, three times in a row, "stayed out of reach ... for 8 s" each, while
      // three more blazes shot; n3 random 1 of the 5j review, dead 40 s later).
      const reachable = (e: EntityInfo): boolean => {
        const entity = bot.entities[e.id];
        return !!entity && entityInReach(bot, entity).ok;
      };
      // 5r: a mob that strikes at hand first, of any kind (the one that hit the bot last), with the
      // shield by its kind: a flight or cover does not stop it, and the walls were not chosen above
      // (one alone, or no blocks). Before, only a wither skeleton within 2.5 was fought so; J's first
      // life (5n): fight_close took a blaze within reach while an angry zombified piglin at hand struck
      // from 10 to 0, the shield down.
      // 17c (parched.ts weakAtHand, parchedKnobs.weakCover): weakened by a parched's arrows with a sword whose hit the Weakness
      // leaves at 2 or less, no walking shooter at hand is fought here: out of its sight below (take_cover).
      const weakHand = weakAtHand(chooseWeapon(bot), weaknessOf(bot));
      const atHandFought = !armed
        ? undefined
        : (melee.atHand ?? hostiles.find((e) => (((NOT_CHASED.has(e.name) || SHOOTERS.has(e.name)) && e.distance <= DEFEND_RANGE && reachable(e) && !(weakHand && WALKING_SHOOTERS.has(e.name))) || (e.name === "wither_skeleton" && e.distance <= WITHER_AT_HAND)) && !LEFT_TO_THE_PROGRAM.has(e.name) && !NO_MELEE.has(e.name)));
      // 17c2 (parched.ts, parchedKnobs.weakFlee): weakened so, none at hand fought here (but WEAK_STILL_FOUGHT's kinds): the cover or
      // the flight below.
      const blazeAtHand = atHandFought && weakNow && !WEAK_STILL_FOUGHT.has(atHandFought.name) ? undefined : atHandFought;
      if (blazeAtHand && this.mayReact(blazeAtHand.id)) {
        const whyClose = blazeAtHand === melee.atHand && blazeAtHand.id !== nearest.id ? `${why}; ${blazeAtHand.name} ${blazeAtHand.distance} blocks away strikes` : why;
        // 21b (healFirst.ts lowNoMeleeWay, healFirstKnobs.noMelee; the owner's word: "so healing always comes before fighting"; z21c's
        // last fights at 8.8 and 4 and z21b's at 8, each within reach): a pillar or the roofed walls where they can be had, the
        // low hold in them; the fight at hand only where neither can.
        const noMelee = this.lowNoMelee(`${whyClose}: within reach`, blazeAtHand, hostiles);
        if (noMelee) return noMelee;
        return this.takeOver("fight_close", `${whyClose}: within reach, fought rather than hidden from`, 12000, async (outer) => {
          // 17c2 (parched.ts boundedByWeakness): ended once the bot is weakened so in it (a parched's arrow), the flight next.
          const weak = boundedByWeakness(outer, { target: blazeAtHand.name, weapon: () => chooseWeapon(bot) });
          const ctx = weak.ctx;
          try {
            const back = await stepBackFromEdge(ctx, blazeAtHand.position);
            // A blaze with a shield carried: the shield up through its bursts, the sword between (5j).
            // The shield by the mob's kind (shield.ts), when one is carried.
            const close = bot.entities[blazeAtHand.id];
            // 15f2 (witherPair.ts pairFocusKnobs): a wither skeleton in the pair's fight by the owner's focus tactic.
            if (close && shieldFightFor(bot, close) && this.focusWanted(blazeAtHand.name)) return `${back ? `${back}; ` : ""}${await this.focusFight(ctx, blazeAtHand.id, chooseWeapon(bot), Date.now() + 10000, {})}`;
            // 16q (docs/phases/16q.md, enderRim.ts): an enderman's blows push the bot about the stand; after each of its swings, back on
            // the ground, 10z's step again where its push carries the bot over a deadly edge (11p's rim guard's moment).
            const enderGuard: MeleeShieldOptions = close && close.name === "enderman" && enderRimKnobs.step ? { rimGuard: () => stepOutOfThePush(ctx) } : {};
            // settle1 (enderAside.ts, asideKnobs.on): an enderman's fight goes on with another at hand that swings while it is out of reach.
            if (close && close.name === "enderman" && asideKnobs.on && shieldFightFor(bot, close)) return `${back ? `${back}; ` : ""}${await fightEndermenAtHand(ctx, blazeAtHand.id, chooseWeapon(bot), 10000, enderGuard)}`;
            if (close && shieldFightFor(bot, close)) return `${back ? `${back}; ` : ""}${(await fightWithShield(ctx, blazeAtHand.id, chooseWeapon(bot), 10000, enderGuard)).text}`;
            const result = await attack(ctx, blazeAtHand.id, { timeoutMs: 10000, heal: false });
            return `${back ? `${back}; ` : ""}killed ${result.killed}`;
          } finally {
            weak.stop();
            if (weak.why()) this.choreCutNow = true;
          }
        }, blazeAtHand.id);
      }
      // An enderman teleports after whoever runs: out of its reach upwards instead. A wither
      // skeleton follows a flight through the corridors and hits on (5f: in 4m's n3 runs 6 of 8
      // wither skeleton deaths came after a flight, "a hostile came close again"); three blocks up a
      // pillar is out of its reach (its attack reaches sideways, not up). Only one that is not on the
      // bot yet, and with blocks to climb on; else it is run from, as before. 14k (the owner's decision of
      // 2026-11-30, pillarUp.ts pillarKnobs.witherHigh): from a wither skeleton four up, out of a jumping one's reach.
      // No climb at all while a shooter sees the bot (5l, climbRule.ts): a pillar's top is the most
      // exposed spot in a fortress; from a wither skeleton then the flight, from an enderman the fight.
      const seenWhileClimbing = shooterSeeing(bot);
      // 14k2 (witherClimb.ts witherClimbKnobs.coming, the owner's questions 84 and 85, bows1's armed drill): not from one coming at
      // the bot within 6 (it is at the pillar before the bot is out of its reach, its blow puts the bot off it); 12x's stand or the
      // flight below instead. One whose coming is not read yet (its first look) is looked at once more first: nothing this tick.
      const witherCandidate = nearest.name === "wither_skeleton" && nearest.distance > CLIMB_ONLY_BEYOND && carriesClimbBlocks(bot) && !seenWhileClimbing;
      const witherRead = witherCandidate ? witherClimbRead(nearest.distance, this.closing.looks(nearest.id), this.closing.coming(nearest.id)) : "none";
      if (witherRead === "look_again") return;
      const climbFromWither = witherRead === "climb";
      // 14k2 (witherClimbKnobs.afterFlight): not climbed from (for its coming, or on the bot within CLIMB_ONLY_BEYOND: the second
      // look's quarter second brings the old drill's walking one there): the low-health flight below, the climb at its end.
      const climbAfterFlightFrom = nearest.name === "wither_skeleton" && !climbFromWither && carriesClimbBlocks(bot) && !seenWhileClimbing ? nearest.id : null;
      // 12x (witherPair.ts loneWitherStands, z11t-s4): a lone wither skeleton in the full kit, no climb: stood against, not run from.
      // 13u (z13a-s1): a worn-out piece with WORN_STAND_USES uses or more left counted in its kit (caution.ts standGearOf).
      const witherKit = fullKit(witherPairKnobs.wornStand ? standGearOf(bot, WORN_STAND_USES) : careGearOf(bot));
      // 20c (loneStriker.ts withoutSkeletonBesideLone, z20f-s7): in that kit with a shield, one skeleton beside it is no other mob
      // of the stand's read (the climb stays off while it sees the bot: 5l).
      const loneRead = withoutSkeletonBesideLone(hostiles, witherKit && carriesShield(bot));
      const loneWither = nearest.name === "wither_skeleton" && loneFastStriker(loneRead, chooseWeapon(bot), (e) => e.id === nearest.id, hittable, (e) => SHOOTERS.has(e.name) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position)) !== null;
      if (loneWitherStands(nearest, loneWither, witherKit, climbFromWither) && this.mayReact(nearest.id)) {
        // 18e (weakNoHarmWalls): weakened so that the hit does no damage, the walls where they close, not the stand.
        // 21b (lowNoMelee): a pillar or the roofed walls where they can be had, not the stand.
        return this.lowNoMelee(`${why}: a lone wither_skeleton follows a flight`, nearest, hostiles) ?? this.weakNoHarmWalls(`${why}: a lone wither_skeleton follows a flight`, nearest) ?? this.takeOver("fight_close", `${why}: a lone wither_skeleton follows a flight, stood against with the shield`, LONE_FAST_MS, (ctx) => standAgainst(ctx, nearest.id, LONE_FAST_MS - 2000), nearest.id);
      }
      if (nearest.name === "enderman" || climbFromWither) {
        // 21b (lowNoMelee): where no climb begins (on the bot, a shooter sees it), the roofed walls first where they close; not from an
        // enderman (healFirst.ts NO_WALLS_FROM: z21b's "fought on" at 1.4 stays, the walls measured worse).
        const noClimb = nearest.distance <= CLIMB_ONLY_BEYOND || !!seenWhileClimbing;
        const walledFirst = noClimb ? this.lowNoMelee(`${why}: no climb (${nearest.distance <= CLIMB_ONLY_BEYOND ? "it is on the bot" : "a shooter sees the bot"})`, nearest, hostiles) : null;
        if (walledFirst) return walledFirst;
        return this.takeOver("climb_away", why, 40000, async (ctx) => {
          // One that is on the bot already hits it all the way up: measured at health 7 with it 2
          // blocks off, 6 of 8 climbs died within 4 s, 0 of 6 that fought at once.
          const climb =
            nearest.distance <= CLIMB_ONLY_BEYOND
              ? { onTop: false, text: "it is on the bot, no time to climb" }
              : seenWhileClimbing
                ? { onTop: false, text: `no climb: ${seenWhileClimbing.name} ${seenWhileClimbing.distance} blocks away sees the bot` }
                : await climbAway(ctx, nearest.name === "wither_skeleton" ? witherClimbMax(pillarKnobs.witherHigh) : REFLEX_CLIMB);
          // On top: rest there, then down again once the mob below is gone or dead (5l, tidy.ts).
          if (climb.onTop) return `${climb.text}; ${await recover(ctx, true)}; ${await tidyWhenSafe(ctx, CLIMB_DOWN_WAIT_MS)}`;
          // 21b (lowNoMelee): no climb after all, the roofed walls where they close and the low hold in them, before the stand or the fight;
          // not from an enderman (healFirst.ts NO_WALLS_FROM).
          const walled = healFirstKnobs.noMelee && !NO_WALLS_FROM.has(nearest.name) ? await this.lowWallsHeld(ctx) : null;
          if (walled) return `${climb.text}; no melee at low health: ${walled}`;
          // 12x: no climb after all (no room above): a lone wither skeleton in the full kit stood against, as above.
          if (loneWitherStands(nearest, loneWither, witherKit, false)) return `${climb.text}; stood against with the shield: ${await standAgainst(ctx, nearest.id, LONE_FAST_MS - 2000)}`;
          if (nearest.name === "wither_skeleton") {
            const trail = this.retreatTrail();
            return `${climb.text}; ${await flee(ctx, trail, this.rewind)}; ${await recover(ctx)}`;
          }
          // Only a climb that ended on top rests out of reach. Otherwise the bot fights on: an angry
          // enderman that is looked at while it is fought stands still and seldom hits; one that is
          // run from hits freely and is faster. Measured at health 8 with no blocks: fighting on, 4
          // of 4 survived (2 to 4 damage taken); running, 3 of 4 died.
          // 10l: the enderman's own fight (endermanFight.ts: the shield up until its blow, then the sword; no chase
          // through the rock), its pearl picked up after.
          if (endermanHere(bot, "enderman")) return `${climb.text}; fought on: ${await fightEndermanThenPearl(ctx, nearest.id, 20000)}`;
          const fought = await attack(ctx, nearest.id, { timeoutMs: 20000, heal: false }).then(
            (r) => `fought on: killed ${r.killed}`,
            (error) => `fought on: ${error instanceof Error ? error.message : String(error)}`
          );
          return `${climb.text}; ${fought}`;
        });
      }
      // 6a, inside the owner's flee-first rule (walls only where the terrain leaves no way out): in a
      // one-wide passage whose only way out leads through the mobs, plain melee mobs only (the zombie kind),
      // the passage closed toward them with carried blocks where a player can place one, then eat and fight
      // on at the walls; the walls dug back once nothing is about (bunker, tidy.ts). In r1's rebuilt stair
      // with five zombies the low-health flight went back up the stair into them and the bot died in 2 of
      // 5 runs, on the line before 6a 2 of 3, hit once a second while it fled.
      const cornered = armed && carriedWallBlocks(bot) >= CORNER_BLOCKS && !sealedAround(bot) ? corneredBy(bot, hostiles) : null;
      // 7h (z1p-s1: in a one-wide stair, a zombie 0.6 off in the cell toward them, "the passage closed toward them", no
      // block went in, five blows in 3 s, dead): not walled toward a mob at hand, nor where the walls cannot go up, while
      // there is a way out of their reach (outOfReachOf: a cell back and the passage closed there, or up a pillar); the
      // walls as before where they close with no cell held.
      const cornerWalls = cornered ? wallPlanOf(bot) : null;
      const cornerTrail = cornerWalls ? this.retreatTrail() : null;
      const cornerOut = cornerWalls && (cornerWalls.held > 0 || !cornerWalls.canClose) ? outOfReachOf(bot, cornerWalls, hostiles, cornerWalls.canClose ? (c) => bunker(c) : async (c) => `${await flee(c, cornerTrail, this.rewind)}; ${await recover(c)}`) : null;
      // 16o, the owner's word (z16f-s7, passageFight.ts stuckInPassage, docs/phases/16o.md): under 12 in a one-wide passage, stuck:
      // a mob standing in the bot's own column (no block goes in under it, no wall round it, it goes where the bot goes): that
      // mob fought with what the bot has, even without a shield, not the climb under its blows nor the flight with it on the bot
      // (the run: "3 of the ceiling dug first", none dug in 3 s, 7.9 to 0).
      const stuckAt = this.stuckNow(hostiles, cornerOut?.way === "back" || (!!cornerWalls && cornerWalls.canClose && cornerWalls.held === 0));
      if (stuckAt && this.mayReact(stuckAt.id)) {
        // 18e (weakNoHarmWalls): weakened so that the hit does no damage, the walls where they close after all, not the fight.
        return this.weakNoHarmWalls(`${why}${cornered ? `, ${cornered}` : ", in a one-wide passage"}: stuck, the ${stuckAt.name} in its own cell`, stuckAt) ?? this.takeOver("fight_close", `${why}${cornered ? `, ${cornered}` : ", in a one-wide passage"}: stuck, the ${stuckAt.name} in its own cell (no flight, no climb, no walls with it there): fought with the ${chooseWeapon(bot)}`, PASSAGE_FIGHT_MS, (ctx) => this.defendFight(ctx, stuckAt, true, PASSAGE_FIGHT_MS - 2000), stuckAt.id);
      }
      if (cornered && cornerOut && this.mayReact(nearest.id)) {
        // 16o, the owner's word: the climb watched; a mob that comes into the bot's own column before it is up (under 12) is the
        // stuck case above, fought then (z16f-s7's reproduction: the zombie touching the column at the break-off, in it while
        // the ceiling was dug, 6.9 to 0).
        const react = cornerOut.way === "pillar" && passageKnobs.stuck ? (ctx: ActionContext) => this.climbUnlessStuck(ctx, cornerOut.react) : cornerOut.react;
        return this.takeOver("break_off", `${why}, ${cornered}: ${cornerOut.why}`, PILLAR_REACTION_MS, react, nearest.id);
      }
      if (cornered && cornerWalls?.canClose && this.mayReact(nearest.id)) {
        return this.takeOver("break_off", `${why}, ${cornered}: the passage closed toward them`, 45000, (ctx) => bunker(ctx), nearest.id);
      }
      // 6x (6w's deaths 4 and 5, z1k A: the low-health flight stood where it began among zombies in a closed place, hit
      // five times, dead): no way out through the terrain at all (shutInBy, the group flight's own test): the walls
      // between, as that flight walls in there, and the one at hand fought in them (bunker).
      const shutIn = carriedWallBlocks(bot) >= BUNKER_BLOCKS && !sealedAround(bot) ? shutInBy(bot, hostiles.filter((e) => e.distance <= ATTACKER_RANGE)) : null;
      // 7d: only where the walls can go up (z1n-s5: shut in, by the line's search, on a pillar's top in a waterfall with
      // zombies in the water at it; 6 of the 8 cells had nothing to place against, 2 held zombies; 0 placed).
      const shutWalls = shutIn ? wallPlanOf(bot) : null;
      const wallsUp = !!shutWalls?.canClose;
      // 7h: where they cannot go up, or a mob at hand holds a cell of theirs, out of their reach where there is a way
      // (outOfReachOf); else as 7d.
      const shutTrail = shutWalls ? this.retreatTrail() : null;
      const shutLine = shutWalls && (!wallsUp || shutWalls.held > 0) ? outOfReachOf(bot, shutWalls, hostiles, wallsUp ? (c) => bunker(c, { wallsFirst: true }) : async (c) => `${await flee(c, shutTrail, this.rewind)}; ${await recover(c)}`) : null;
      // 15m (z15h-s10, kinStand.ts shutInStand): in the stand kit with only the kin about, no climb under their blows (one at
      // hand: the stand now), and where no flight, wall or climb is left the stand by the shield rule, not the flight that has
      // nowhere to go (the climb first where none is at hand yet; the stand where it did not get up).
      const shutStand = shutWalls && (!wallsUp || shutWalls.held > 0) ? shutInStand({ kit: standKit(careGearOf(bot)), hostiles, canHurt: hittable, shooter: (e) => SHOOTERS.has(e.name) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position), now: Date.now(), way: shutLine?.way ?? null, wallsClose: wallsUp }) : null;
      // 18e: no weakNoHarmWalls here: this stand is only where the walls do not close or a cell is held (shutWalls above).
      if (shutIn && shutStand?.stand === "now" && this.mayReact(shutStand.target.id)) {
        const what = shutLine ? "no climb under their blows" : `no walls can go up here (${shutWalls?.why ?? ""}) and no climb`;
        return this.takeOver("fight_close", `${why}, no way out through the terrain (${shutIn}), ${what}: stood against with the shield`, KIN_STAND_MS + 2000, (ctx) => standAgainstKin(ctx), shutStand.target.id);
      }
      const shutOut = shutLine && shutStand?.stand === "if_no_pillar" ? { ...shutLine, react: (c: ActionContext) => pillarOrElse(c, (cc) => standAgainstKin(cc)) } : shutLine;
      if (shutIn && shutOut && this.mayReact(nearest.id)) {
        return this.takeOver("break_off", `${why}, no way out through the terrain (${shutIn}): ${shutOut.why}`, PILLAR_REACTION_MS, shutOut.react, nearest.id);
      }
      if (shutIn && wallsUp && this.mayReact(nearest.id)) {
        return this.takeOver("break_off", `${why}, no way out through the terrain (${shutIn}): walled in`, 45000, (ctx) => bunker(ctx, { wallsFirst: true }), nearest.id);
      }
      const noWalls = shutIn && !wallsUp ? `, no way out through the terrain (${shutIn}) and no walls can go up here (${shutWalls?.why ?? ""})` : "";
      // 8n (z4d-s4 at 26.53 min): walled in with a shooter about and the hold above put off after one that did not heal, the
      // program has the bot, as 5l meant, not a reaction out of the walls (cover, the flight). There, food 15 and rotten
      // flesh its only food, the hold ended at health 1 after 8 s; 0.7 s on the flight below cut the model's meal, put a
      // block under the feet and went over its own west wall into three skeletons' sight: shot in 1.6 s, after 31 s in the
      // walls without a hurt. The round's test: cover from a skeleton seen over the walls went out through its own wall
      // the same way (6 times, 2 dead within 12 s). The fight at one in reach and the guard at a drawn bow are as before.
      if (walledShooter && heldInVain) return;
      // Distance does not help against what shoots; being out of its sight does. Unless a mob that
      // fights in melee is at arm's length: hiding from the shooter does nothing about that one
      // (n2: take_cover with a wither skeleton at 3 blocks, twice, then dead).
      const meleeClose = hostiles.some((e) => !SHOOTERS.has(e.name) && !NOT_CHASED.has(e.name) && !NO_MELEE.has(e.name) && e.distance <= MELEE_CLOSE);
      const shooter = meleeClose ? undefined : hostiles.find((e) => SHOOTERS.has(e.name) && e.distance <= RANGED_ATTACKER_RANGE && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
      if (shooter && this.mayReact(shooter.id)) {
        const trail = this.trail.slice();
        // 17a (pillagers.ts noRestInPillagerSight): from a pillager with no shield, as bare: no rest in its sight (z17b-s2's rest
        // ate standing while it walked back into sight, two bolts, dead).
        // 17c (parched.ts, parchedKnobs.weakCover): weakened so, no rest in a walking shooter's sight either (13w's bare rest).
        const noRest = (bareShooterKnobs.rest && (!armed || weakHand)) || noRestInPillagerSight({ shooter: shooter.name, shield: carriesShield(bot) });
        return this.takeOver("take_cover", `${why}, ${shooter.name} shooting`, 40000, async (ctx) => `${await takeCover(ctx, shooter.id, trail)}; ${await recover(ctx, false, noRest)}`, shooter.id);
      }
      // 7d: where only the water leads away (no refuge on dry land, one through the water), that way: the flight by
      // direction and the dry one see none there (z1n-s5's pillar in its waterfall).
      if (!shutIn && this.mayReact(nearest.id) && wetWayOut(bot, hostiles.filter((e) => e.distance <= ATTACKER_RANGE && !NO_MELEE.has(e.name)))) {
        return this.takeOver("flee", `${why}, the way out through the water`, 40000, async (ctx) => `${await leaveByWater(ctx)}; ${await recover(ctx)}`);
      }
      // 7h (z1o-s1's kind with 7d: a closed cave of 85 cells with room, the flight to its far end and the zombies after it,
      // dead in 15 to 26 s): in a closed place they follow it through, those near all of the kind a pillar keeps off, the
      // flight first (flee-first), then up a pillar out of their reach where it ended (pillarUp.ts), else the rest as before.
      // Not from inside walls round it already (walls7d's test 4: a second reaction in the walls of the first, "a closed place of 1 cells").
      const closed = !shutIn && !sealedAround(bot) ? closedPlaceOf(bot, hostiles) : null;
      if (closed && this.mayReact(nearest.id)) {
        const trail = this.retreatTrail();
        const perched = pillarPlanOf(bot);
        const held = perched.ok && perched.blocks === 0;
        return this.takeOver("flee", `${why}, ${closed}: ${held ? "held where it stands" : "away first, then up a pillar out of their reach"}`, PILLAR_REACTION_MS + 15000, async (ctx) => {
          // On its pillar out of their reach already (the last hold's end with them still below): not off it.
          const ran = held ? perched.why : await fleeWhileItGains(ctx, (c) => flee(c, trail, this.rewind));
          const up = await pillarOutOfReach(ctx, { near: FLEE_DISTANCE });
          if (up.up) return `${ran}; ${up.text}`;
          // No pillar here (no pickaxe for the ceiling, gravel over it): at the flight's end, with none at hand yet, the
          // walls where they can close at once (7d's test 4 has no pickaxe: the zombies came to the walls, 0 of 3 alive).
          const walls = wallPlanOf(bot);
          if (walls.canClose && walls.held === 0 && carriedWallBlocks(bot) >= BUNKER_BLOCKS) return `${ran}; ${up.text}; ${await bunker(ctx, { wallsFirst: true })}`;
          return `${ran}; ${up.text}; ${await recover(ctx)}`;
        });
      }
      // 12r (z11j-s4, kinStand.ts): in the stand kit, the kin only about, a flight from them failed within 20 s: the stand by
      // the shield rule where the bot is, not the same flight again with the shield down.
      // Not the tick's answer to the hurt watch's cut (9u, the owner's word: after a cut in danger the flight first; its own
      // chain answers a second cut with the fight where it stands).
      const kin = this.cutFlightNext ? null : kinToStand({ kit: standKit(careGearOf(bot)), hostiles, canHurt: hittable, shooter: (e) => SHOOTERS.has(e.name) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position), failedAt: this.kinFlightFailedAt, now: Date.now() });
      if (kin && this.mayReact(kin.target.id)) {
        const ago = ((Date.now() - (this.kinFlightFailedAt ?? Date.now())) / 1000).toFixed(1);
        // 18e (weakNoHarmWalls): weakened so that the hit does no damage, the walls where they close, not the stand.
        // 21b (lowNoMelee): a pillar or the roofed walls where they can be had, not the stand.
        const walls = this.lowNoMelee(`${why}: the flight from ${kin.kin === 1 ? `the ${kin.target.name}` : `${kin.kin} of the kin`} failed ${ago} s ago`, kin.target, hostiles) ?? this.weakNoHarmWalls(`${why}: the flight from ${kin.kin === 1 ? `the ${kin.target.name}` : `${kin.kin} of the kin`} failed ${ago} s ago`, kin.target);
        if (walls) return walls;
        return this.takeOver("fight_close", `${why}: the flight from ${kin.kin === 1 ? `the ${kin.target.name}` : `${kin.kin} of the kin`} failed ${ago} s ago (a blow in it or one close at its end): stood against with the shield`, KIN_STAND_MS + 2000, (ctx) => standAgainstKin(ctx), kin.target.id);
      }
      const trail = this.retreatTrail();
      // 17e (caveFlight.ts, the owner's word: out of gear the cave is locked, in a flight too; rather the fight against a single
      // mob than into the cave): the flight's walks under 8u's cave lock; held by it with one plain striker the danger, the stand
      // where the bot is.
      // 17c (parched.ts weakAtHand, parchedKnobs.weakCover): weakened so, from a walking shooter 13w's bare flight (the drill: the
      // cover's two blocks, the parched round them in a second, then this flight ending 14 off in its sight, its follow range): on
      // till out of its sight or BARE_SHOOTER_RANGE off (bareFlightFrom), no rest in its sight after (bareShooterKnobs.rest).
      const weakFrom = weakHand && WALKING_SHOOTERS.has(nearest.name) ? nearest.id : null;
      return this.takeOver("flee", `${why}${noWalls}`, PILLAR_REACTION_MS + 15000, async (ctx) => {
        const lock = caveLockOf(ctx);
        const from = bot.entity.position.clone();
        if (weakFrom !== null && bareShooterKnobs.sight) bareFlightFrom.set(bot, new Set([weakFrom]));
        // 14k3 (witherClimb.ts witherClimbKnobs.atLeg, z13a-s1's bridge): from a wither skeleton not climbed from, the flight's legs end
        // at the first leg's end where the climb after it comes (afterFlight's read below, and room over the bot for it).
        const witherId = climbAfterFlightFrom;
        if (witherId !== null) {
          witherLegStop.set(bot, () => {
            const w = bot.entities[witherId];
            const off = w?.position && mobKnown(bot, w) ? Math.round(w.position.distanceTo(bot.entity.position) * 10) / 10 : null;
            const clear = carriesClimbBlocks(bot) && !shooterSeeing(bot) && nearbyEntities(bot, { kind: "hostile", maxDistance: CLIMB_ONLY_BEYOND }).length === 0;
            return witherClimbAtLeg(off, clear, climbRoomAbove(bot, witherClimbMax(pillarKnobs.witherHigh)));
          });
        }
        // cell1 (ownCellKnobs.start, fleeOrCellFoe): no flight, or the flight cut, while walls stand round the bot with a hostile
        // mob that attacks it in its own cell; the fight below then. In gear (no cave lock) the flight's legs stood in the hole
        // under a brute's blows until the bot died, and its end was never reached (cell1.itest.ts, case brute).
        // 20a (flightWay.ts): hit on the way, into the wall at once (digIntoWall).
        const fled = await fleeOrCellFoe(lock.ctx, (c) => flee(c, trail, this.rewind, SAFE_DISTANCE, (c2, hits) => this.digIntoWall(c2, hits, `hit ${hits} times on the way with a mob that strikes at hand, below ground`, false, false, true, true))).finally(() => {
          if (weakFrom !== null) bareFlightFrom.delete(bot);
          if (witherId !== null) witherLegStop.delete(bot);
        });
        // cell1 (ownCell.ts, docs/phases/cell1.md; the owner's word of 2026-12-14): the flight not possible (held by the lock where
        // it began, or walls round the bot) with a hostile mob that attacks the bot in its own cell: that mob fought first, where
        // the bot stands; then the flight's end as before. No such mob: `ran` the flight's words alone.
        const inCell = await ownCellFight(ctx, lock, from);
        const ran = inCell ? `${fled}; ${inCell}` : fled;
        // 20a: walled in on the way already (the flight's dig-in): neither the held flight's answers nor a second dig-in.
        const walled = flightWayKnobs.dig && !!bot.entity && sealedAround(bot);
        const held = walled ? "" : await this.heldOutOfCave(ctx, lock, from);
        // 20a (flightWay.ts flightDigWanted): not held by the cave lock (in full gear), got nowhere or hit on the way with a mob that
        // strikes still near: into the wall at once (19c's dig-in), not the rest that "a hostile came close again" ends.
        const dug = held || walled ? "" : await this.digInAfterFlight(ctx, from);
        if (dug) return `${ran}; ${dug}`;
        // 14k2 (witherClimb.ts witherClimbKnobs.afterFlight): from a wither skeleton not climbed from (coming within 6, or within
        // 4), the climb now where the flight has put it 6 off or more (the line's climbs begun there at one coming: up 4 every time),
        // then the rest on top out of its reach; not where the flight was held or walled in, nor with another at hand.
        if (climbAfterFlightFrom !== null && !held && !walled) {
          const fledWither = bot.entities[climbAfterFlightFrom];
          const off = fledWither?.position && mobKnown(bot, fledWither) ? Math.round(fledWither.position.distanceTo(bot.entity.position) * 10) / 10 : null;
          const other = nearbyEntities(bot, { kind: "hostile", maxDistance: CLIMB_ONLY_BEYOND }).length > 0;
          const clear = carriesClimbBlocks(bot) && !shooterSeeing(bot) && !other;
          if (witherClimbAfterFlight(off, clear)) {
            const climb = await climbAway(ctx, witherClimbMax(pillarKnobs.witherHigh));
            const then = `then up from the wither_skeleton ${off} blocks away: ${climb.text}`;
            if (climb.onTop) return `${ran}; ${then}; ${await recover(ctx, true)}; ${await tidyWhenSafe(ctx, CLIMB_DOWN_WAIT_MS)}`;
            // 14k3 (witherClimb.ts witherClimbKnobs.roof, 14o's corridor): no room above, under a roof: 7h's pillar out of its
            // reach, the ceiling dug first, where the flight has put it WITHER_ROOF_CLEAR off; it holds on top and comes down itself.
            if (climb.text === NO_ROOM_TO_CLIMB && witherClimbUnderRoof(off, clear)) {
              const up = await pillarOutOfReach(ctx, { near: FLEE_DISTANCE });
              if (up.up) return `${ran}; ${then}; ${up.text}`;
              return `${ran}; ${then}; ${up.text}; ${await recover(ctx)}`;
            }
            return `${ran}; ${then}; ${await recover(ctx)}`;
          }
        }
        return `${ran}${held ? `; ${held}` : ""}; ${await recover(ctx, false, weakFrom !== null && bareShooterKnobs.rest)}`;
      });
    }
    // 6p: at night at the surface with little armour from further off (caution.ts: 10 with none, 8 with part).
    const unarmedRange = care.unarmedFleeRange;
    // 17c2 (parched.ts, parchedKnobs.weakFlee, the owner's word): weakened so, this flight as for a bot with no weapon, not the
    // defend's chase below; not from WEAK_STILL_FOUGHT's kinds (the defend as before).
    const fledFromAny = nearest && (!armed || weakNow) ? this.fleeFromUnarmed(hostiles, wasHit ? hitBy?.id : undefined) : undefined;
    const fledFrom = armed && fledFromAny && WEAK_STILL_FOUGHT.has(fledFromAny.name) ? undefined : fledFromAny;
    // 13w: hit by a walking shooter within its shots' reach, the bare flight (bareShooterKnobs.flee), not the chase below.
    // The shooter that hit it, not only the nearest hostile (the drill: a second pillager nearer, the hitter 8.1 off chased).
    const shotBy = fledFrom && bareShooterKnobs.flee && wasHit && hitBy && Date.now() - hitBy.t < 3000 ? hostiles.find((e) => e.id === hitBy.id && WALKING_SHOOTERS.has(e.name) && e.distance <= RANGED_ATTACKER_RANGE) : undefined;
    // 20e3 (pickaxeFight.ts): with no sword and none to be made, the pickaxe's stand instead of this flight (pickStand above), and
    // no flight while none of them can hurt the bot yet (pickWait).
    if (fledFrom && pickStand && (fledFrom.distance <= unarmedRange || (wasHit && fledFrom.distance <= ATTACKER_RANGE)) && this.mayReact(pickStand.foes[0].id)) return this.pickaxeStand(`no weapon and ${pickStand.why}`, pickStand);
    if (fledFrom && !pickStand && !pickWait && (fledFrom.distance <= unarmedRange || (wasHit && fledFrom.distance <= ATTACKER_RANGE) || shotBy)) {
      const count = hostiles.filter((e) => e.distance <= Math.max(ATTACKER_RANGE, unarmedRange)).length;
      const careWords = unarmedRange > UNARMED_FLEE_RANGE && fledFrom.distance > UNARMED_FLEE_RANGE ? ` (${care.words}: from ${unarmedRange})` : "";
      const what = `${count > 1 ? `${count} hostiles, nearest ${fledFrom.name} ${fledFrom.distance} blocks away` : `${fledFrom.name} ${fledFrom.distance} blocks away`}${careWords}`;
      // A sword from what is carried, instead of a flight (5i: in r1 run 2 a zombie that stayed near a
      // water pocket cut every program for ten minutes, the craft that would have ended it among them).
      // Then the fight is the defend reflex's. Not again for a while if it fails.
      // 17c2: weakened, a weapon carried: no sword made.
      const plan = !armed && Date.now() >= this.armAgainAt && !this.choreHeld("arm_up") ? armingPlan(bot) : null;
      if (plan) {
        return this.takeOver("arm_up", `no weapon and ${what}: a ${plan.sword} made from what is carried, instead of a flight`, 20000, (ctx) => this.armUpCounted(ctx, plan));
      }
      const trail = this.retreatTrail();
      return this.takeOver("flee", `${weakNow ?? "no weapon"} and ${what}`, 15000, async (ctx) => {
        const from = bot.entity.position.clone();
        // 13w: from a walking shooter, on till out of its sight or beyond its shots' reach (bareShooterKnobs.sight).
        const shooterFled = bareShooterKnobs.sight ? (shotBy ?? (WALKING_SHOOTERS.has(fledFrom.name) ? fledFrom : undefined)) : undefined;
        if (shooterFled) bareFlightFrom.set(bot, new Set([shooterFled.id]));
        // 17e (caveFlight.ts, the owner's word: "even without tools ... rather fight a zombie than go into the cave"): the
        // flight's walks under 8u's cave lock; held by it with one plain striker the danger, the stand where the bot is.
        const lock = caveLockOf(ctx);
        // cell1 (ownCellKnobs.start): as the low-health flight above.
        const fled = await fleeOrCellFoe(lock.ctx, (c) => flee(c, trail, this.rewind)).finally(() => {
          if (shooterFled) bareFlightFrom.delete(bot);
        });
        // cell1 (ownCell.ts): as the low-health flight's end above: the mob that attacks the bot in its own cell fought first.
        const inCell = await ownCellFight(ctx, lock, from);
        const outcome = inCell ? `${fled}; ${inCell}` : fled;
        const held = await this.heldOutOfCave(ctx, lock, from);
        if (held) return `${outcome}; ${held}`;
        const still = nearbyEntities(bot, { kind: "hostile", maxDistance: unarmedRange }).find((e) => e.id === fledFrom.id);
        if (still && bot.entity.position.distanceTo(from) < STANDOFF_MOVED) {
          this.standoff.set(still.id, { until: Date.now() + STANDOFF_MS, distance: still.distance });
          return `${outcome}; ${still.name} does not come after the bot: not run from again for ${STANDOFF_MS / 1000} s unless it comes closer`;
        }
        return outcome;
      });
    }
    // Bare in a blaze's or a ghast's sight (5l): out of its sight first. In the 5j review runs 7 of the
    // 11 blaze deaths came bare, after a respawn, the bot walked back to the spawner for its things
    // or stood in the open within the blazes' sight; a player without a sword keeps out of it. Each
    // shooter at most three times in 10 s (handBack.ts), so a program that walks back in is not cut
    // for ever.
    // Bare: no weapon at all, a bow with arrows counting as one (it shoots back when shot at).
    const seenBy = !armed && !carriesBow(bot) && !(this.host.busy && walledIn(bot)) && !sealed ? knownHostiles(bot, BARE_SEEN_WITHIN).find((e) => (e.name === "blaze" || e.name === "ghast") && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position)) : undefined;
    if (seenBy && this.mayReact(seenBy.id)) {
      const trail = this.trail.slice();
      return this.takeOver("take_cover", `no weapon, in the sight of ${seenBy.name} ${seenBy.distance} blocks away`, 15000, (ctx) => takeCover(ctx, seenBy.id, trail), seenBy.id);
    }
    // Shot at from afar by something that hovers: out of its sight, not after it.
    // With a shield the next burst of a blaze is the guard's (above); between bursts it is no reason to
    // run. In a stand (walled in on 5 or more of the 8 sides at head height, helpers.blazeStand) the
    // program fights the blazes itself: shooting back or hiding would break it off (5j, the server
    // test: the stand was cut by shoot_back within 5 s).
    // 18k (wallGap.ts programStand): not walls shut all round and over the head (sealedIn's blocks: a break-off's, not a stand,
    // which is open toward the spawner) with a mob in reach through a gap (z18f-s7: mc.wait in them, 9 blows, no answer).
    const stand = programStand(this.host.busy, walledIn(bot), walledShut && !sealed);
    // Among two or more shooters in sight (5l): neither a shooting match (drawing the bow, standing, the
    // shield down, the others hit: in the server test with five blazes kept coming 4 of 12 fireball
    // hits came in shoot_back) nor cover from one in the others' sight; with a shield the guard is
    // beside whatever the bot does, and at low health the break-off walls it in.
    // 20c (farBlaze.ts `cover`, z20f-s7: a blaze 23 off, two of its fireballs through the model's waits with the shield down, the
    // bot alight and standing from 20 to 11.6): hit by a blaze or alight from its hit, standing, no cage: out of its sight too,
    // the shield carried or not (the line's "the next burst is the guard's" held it in the blaze's line).
    const lastPoint = this.trail[this.trail.length - 1];
    const blazeCover = !sealed && hitBy?.name === "blaze" && coverFromBlaze({ hitByBlaze: true, sinceHitMs: Date.now() - hitBy.t, burning: onFire(bot.entity), walking: walkingNow(bot), stoodMs: lastPoint ? Date.now() - lastPoint.t : 0, cage: cagePhase(bot) !== null });
    // chk3b: not where the last hit was that blaze's own blow (blowStruck: the defend's), not its fireball.
    const shotAt = !(blowStruck && hitBy?.id === blowStruck.id && hitWasBlow(blowsOn(bot), hitBy)) && ((wasHit && hitBy && Date.now() - hitBy.t < 3000 && NOT_CHASED.has(hitBy.name)) || blazeCover);
    const crowd = shotAt && carriesShield(bot) ? knownHostiles(bot, 24).filter((e) => (NOT_CHASED.has(e.name) || SHOOTERS.has(e.name)) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position)).length >= 2 : false;
    if (shotAt && hitBy && !crowd && !LEFT_TO_THE_PROGRAM.has(hitBy.name) && !(hitBy.name === "blaze" && carriesShield(bot) && !carriesBow(bot) && !blazeCover) && !stand) {
      const candidate = bot.entities[hitBy.id];
      const shooter = candidate && !isDead(bot, candidate) ? candidate : undefined;
      // 20c3 (farBlaze.ts perceivedShotKnobs.coverEyes, the owner's word on 20c2's question 3): a blaze's sight read from its eyes
      // (BLAZE_EYES), the cover built against them, as 20c2's cover after a salvo (its middle's line met the bridge's fence while its
      // eyes saw the bot). Else the middle, as before.
      const shooterEyes = hitBy.name === "blaze" && perceivedShotKnobs.coverEyes ? BLAZE_EYES : undefined;
      if (shooter?.position && shooter.position.distanceTo(bot.entity.position) > DEFEND_RANGE && inSightOf(bot, shooter.position.offset(0, shooterEyes ?? (shooter.height ?? 1.8) / 2, 0), bot.entity.position) && this.mayReact(shooter.id)) {
        const distance = Math.round(shooter.position.distanceTo(bot.entity.position));
        // With a bow it is shot back at; without one, or with no clear line, the bot gets out of its sight.
        // At low health it is hidden from, not shot at: a shooting match it is losing ends in fire.
        // 13o: a ghast is shot by ghastBow.ts's rule (above: the hit all but sure, the stand clear of its burst's push), not here.
        if (hitBy.name !== "ghast" && carriesBow(bot) && bot.health > fleeAt(bot) && distance <= MAX_SHOT_DISTANCE && lineToTarget(bot, shooter) && !neutralInLine(bot, shooter)) {
          return this.takeOver("shoot_back", `shot at by ${hitBy.name} from ${distance} blocks`, 20000, async (ctx) => {
            // Not walked anywhere for a line: under fire that is the take-cover reflex's business (5f).
            const result = await shoot(ctx, shooter, { shots: SHOOT_BACK_ARROWS, timeoutMs: 18000, waitForLineMs: 1000, moveForLine: false });
            return `${result.killed ? `killed ${result.target}` : `${result.target} still alive`} with ${result.hits} hits of ${result.shots} arrows`;
          }, shooter.id);
        }
        // 8w, the owner's word (ghastDodge.ts): no cover from a ghast, no wall built against it: the program walks on.
        if (hitBy.name !== "ghast") {
          // 6h: the bow kept for the End (bowLock.ts): out of its sight instead, and said why (once in a while).
          const held = holdsBowAndArrows(bot) && !carriesBow(bot) ? bowHeldBack(bot, `shoot_back at ${hitBy.name}`) : null;
          const trail = this.trail.slice();
          // 20c2: the salvo of this blaze answered by this cover.
          if (hitBy.name === "blaze") answerSalvo(bot, hitBy.id);
          return this.takeOver("take_cover", `shot at by ${hitBy.name} from ${distance} blocks${held ? "; the bow kept for the End" : ""}`, 10000, (ctx) => takeCover(ctx, hitBy.id, trail, shooterEyes), hitBy.id);
        }
      }
    }
    // 20c2 (farBlaze.ts walkOnKnobs.afterSalvo, the owner's word on 20c's question 1: "after the first salvo walk on, do not stand
    // and let himself be fired at for ever"): a blaze's salvo at the bot over, hit or not, the bot standing (20c's cover's
    // reading): out of its sight before its next (take_cover's way, 20c's cover's conditions: beyond the defend's reach, in its
    // sight, no second shooter in sight, not a walled stand).
    const salvo = this.salvoCoverNow(sealed, stand, lastPoint ? Date.now() - lastPoint.t : 0);
    if (salvo) {
      const trail = this.trail.slice();
      answerSalvo(bot, salvo.id);
      return this.takeOver("take_cover", salvo.why, 10000, (ctx) => takeCover(ctx, salvo.id, trail, BLAZE_EYES), salvo.id);
    }
    // 12o (smallCubes.ts): a small magma cube that struck the bot, struck once where it stands; beside a program the program
    // goes on (no reaction, no cut), as a player swats it and walks on.
    this.swatSmallCube(hitBy, cubesSought);
    // 5x: magma cubes fought in melee to the end, the splits too, out of their touch and off the lava
    // (cubeFight.ts): one near enough to leap at the bot, or one that hit it. Before, the defend reflex's
    // chase walked into each and ended at each kill (5u's magma-lava drill: 15 hits, the splits left).
    // 12o: medium and big ones (the small ones are not in `hostiles`); the fight ends with none of those left, its small
    // splits let be (unless the plan's step is after the cubes). 17i: and the small ones of a swarm (three or more about the
    // bot), none of them let be while it lasts (fightLetsBe).
    const cubeNear = armed && !this.host.activity.fighting && !sealedAround(bot)
      ? [...hostiles, ...swarmed].find((e) => CUBES.has(e.name) && hittable(e) && (e.distance <= touchRadius(cubeSize(bot.entities[e.id])) + CUBE_FIGHT_FROM || (wasHit && hitBy?.id === e.id && e.distance <= ATTACKER_RANGE)))
      : undefined;
    if (cubeNear && this.mayReact(cubeNear.id)) {
      const size = cubeSize(bot.entities[cubeNear.id]);
      const why = `${size >= BIG_CUBE ? "big" : size >= 2 ? "medium" : "small"} ${cubeNear.name} ${cubeNear.distance} blocks away${wasHit && hitBy?.id === cubeNear.id ? ", it hit the bot" : ""}${swarmed.length ? `, ${swarmed.length} small ones within ${SWARM_RADIUS.toFixed(1)}` : ""}`;
      return this.takeOver("fight_cubes", why, 45000, async (ctx) => (await ctx.hand.run(() => fightCubes(ctx, { weapon: chooseWeapon(bot), first: cubeNear.id, maxMs: 40000, letBe: fightLetsBe(bot, cubesSought) ?? undefined }))).text, cubeNear.id);
    }
    // 7r: the pair of spiders at any health above (spiderPair.ts), once one of them is at hand or hit the bot: the stand, not the defend's chase with the shield down.
    const pair = !this.host.activity.fighting && hostiles.some((e) => SPIDERS.has(e.name)) ? spiderPairAbout(bot, hostiles, hittable, (e) => SHOOTERS.has(e.name) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position)) : null;
    const pairAtHand = pair && typeof pair !== "string" ? [...pair.spiders, ...(pair.beside ? [pair.beside] : [])].find((e) => (e.distance <= DEFEND_RANGE && hittable(e)) || (wasHit && hitBy?.id === e.id)) : undefined;
    // 18e (weakNoHarmWalls): weakened so that the hit does no damage, the walls where they close, not the stand.
    if (pair && typeof pair !== "string" && pairAtHand && this.mayReact(pairAtHand.id)) return this.weakNoHarmWalls(pair.why, pairAtHand) ?? this.takeOver("fight_close", pair.why, PAIR_STAND_MS + 2000, (ctx) => standAgainstPair(ctx), pairAtHand.id);
    // 11d (z10s-s5, 192.2 min: a hoglin's first blow on a ledge over a lava lake, no reaction before it, threw the bot 7
    // across into the lava): a mob that strikes coming at the bot from beyond the defend reflex's 3.5 (in sight, within 8,
    // nearer by half a block in the last 1.2 s) where its blow's push by its kind carries the bot over a deadly edge: off that
    // stand before it is at hand, the shield toward it there (rimCharge.ts). Not while a program fights (its chase keeps 7b's
    // edge rules), nor with an enderman about (10l).
    // 12m: one the bot knows of (mobKnown.ts).
    // 19d8 (rimCharge.ts rimChargeKnobs.far): out to 10 where no stand is within reach and no way back along the track.
    const rimCharge = !sealed && !sealedAround(bot) && !this.host.activity.fighting && !attacker ? rimChargeNow(bot, this.closing, (e) => hittable(e) && mobKnown(bot, bot.entities[e.id]), this.rimQuiet, Date.now(), this.trail) : null;
    if (rimCharge && this.mayReact(rimCharge.id)) {
      const trail = this.trail.slice();
      return this.takeOver("off_the_rim", rimCharge.why, RIM_REACTION_MS, (ctx) => offTheRim(ctx, rimCharge, trail, (id) => this.rimQuiet.set(id, Date.now() + RIM_QUIET_MS)), rimCharge.id);
    }
    const target = attacker ?? blowStruck ?? (nearestMelee && (nearestMelee.distance <= DEFEND_RANGE || (wasHit && nearestMelee.distance <= ATTACKER_RANGE)) ? nearestMelee : undefined);
    // A blaze at the stand is the program's (helpers.blazeStand fights the ones within reach; 5j: the
    // defend reflex cut a stand that had 4 rods after 150 s).
    const standsAgainst = target?.name === "blaze" && stand;
    // 7b: a shooter out of reach across a drop the health does not outlive with a margin (fightEdge.ts): out of
    // its sight, or a wall of carried blocks, not the chase over the edge (z1m-s2c, 104.7 min: the defend chase
    // after a skeleton across a ravine sprint-jumped off the stair down to it, 18 down at health 14.8).
    // 9z: a skeleton the cycle found out of reach on foot is not gone after either (OutOfReach): the program goes on.
    const reachMark = target ? this.outOfReach.holds(target.id) : null;
    const reachless = reachMark !== null;
    const across = target && !reachless && !this.host.activity.fighting && !standsAgainst ? shooterAcrossDrop(bot, bot.entities[target.id]) : null;
    if (target && across !== null && this.mayReact(target.id)) {
      const trail = this.trail.slice();
      return this.takeOver("take_cover", `${attacker ? "shot at" : "near"} by ${target.name} ${target.distance} blocks away across a drop of ${across}`, 10000, (ctx) => takeCover(ctx, target.id, trail), target.id);
    }
    // 18d (shooterFight.ts noWayKnobs.defend): shot at again by a skeleton the defend gave up on with no way to it (its mark held
    // while the pathfinder finds none), no shield carried: out of its sight at once, as 7b's across a drop, not the chase back
    // to where the way ends and another stand there. With a shield the guard beside the program meets its arrows (9z's).
    if (target && reachMark?.noWay && noWayKnobs.defend && attacker?.id === target.id && !carriesShield(bot) && !this.host.activity.fighting && this.mayReact(target.id)) {
      const trail = this.trail.slice();
      return this.takeOver("take_cover", `shot at by ${target.name} ${target.distance} blocks away ${OUT_OF_REACH} (${reachMark.why}): out of its sight, not gone after`, 10000, (ctx) => takeCover(ctx, target.id, trail, SKELETON_EYES), target.id);
    }
    // 8v4 (shooterFight.ts besideBlazeKnobs.defend, docs/phases/8v4.md; the owner's 187: "no defend walk to a skeleton out of reach
    // while a blaze within 10 is in sight"): a skeleton of the kind out of the sword's reach, a shield carried, a blaze known in sight
    // within OTHERS_NEAR (besideBlazeKnobs.defendKnown: or known out of sight, as the cycle's start reads it): not the defend's (8v3's
    // wait case: its walk to the ledge's foot, 5 to 17 s, the bot left there in the blaze's line, take_cover finding no cover there
    // at each salvo); the program on, the shield beside it. Another mob at hand is the defend's as with no attacker.
    const blazeHold = target && !reachless && !this.host.activity.fighting ? this.defendBesideBlaze(target) : null;
    if (blazeHold && target) this.noteDefendHeld(target.id, blazeHold);
    const instead = blazeHold && nearestMelee && nearestMelee.id !== target?.id && nearestMelee.distance <= DEFEND_RANGE && !this.defendBesideBlaze(nearestMelee) ? nearestMelee : undefined;
    // 8v6 (shooterFight.ts heldCoverKnobs.cover, off by default, docs/phases/8v6.md; the owner's word on 8v4's question 3): the
    // held skeleton's arrow on the bot, the bot in its sight (from its eyes) and standing (20c's covers' reading: no walk, still for
    // COVER_STOOD_MS; a walk walks on past them), no other mob at hand for the defend: out of its sight, take_cover's way (the spot
    // out of the known blazes' sight too, 18j's alsoFrom; none whose way leads nearer it, 13w; with none a wall of carried blocks
    // toward it from where the bot stands; with neither it stays, the guard's shield beside: no walk back along the trail nor 13w's
    // flight from a walking shooter, which in the drill's second measure ran the field 10 s in the blaze's line), not left in the
    // lane between it and the blaze, the guard's shield toward one of them (8v4's wait case: the skeleton's hits 30 against the
    // line's 6, the lowest 10.8).
    if (blazeHold && target && !instead) {
      const held = bot.entities[target.id];
      const itsEyes = held?.position ? held.position.offset(0, SKELETON_EYES, 0) : null;
      const standing = !walkingNow(bot) && (lastPoint ? Date.now() - lastPoint.t : 0) >= COVER_STOOD_MS;
      if (coverWhileHeld({ held: blazeHold, via: "defend", shotBy: attacker?.id === target.id, inItsSight: !!itsEyes && inSightOf(bot, itsEyes, bot.entity.position), standing }) && this.mayReact(target.id)) {
        const trail = this.trail.slice();
        const blazes = this.blazeEyesBeside();
        return this.takeOver("take_cover", `shot at by ${target.name} ${target.distance} blocks away out of the sword's reach beside a blaze: out of its sight, not gone after`, 10000, (ctx) => takeCover(ctx, target.id, trail, SKELETON_EYES, blazes, true), target.id);
      }
    }
    const defended = blazeHold ? instead : target;
    // 17c2 (parched.ts, parchedKnobs.weakFlee): weakened so, no chase (the flight above, where it holds); WEAK_STILL_FOUGHT's kinds as before.
    const weakTarget = !!defended && weakNow !== null && !WEAK_STILL_FOUGHT.has(defended.name);
    const standsAgainstDefended = instead ? instead.name === "blaze" && stand : standsAgainst;
    if (defended && !reachless && !this.host.activity.fighting && !standsAgainstDefended && !weakTarget && this.mayReact(defended.id)) {
      // 21b K3 (noShieldPillarNow, the owner's word): no shield in the Nether, only pillar-proof Nether strikers near: up a pillar
      // out of their reach rather than the defend's melee (z21g: the defend with no shield against two wither skeletons, 19.5 to 15.1).
      const up = this.noShieldPillarNow(hostiles, hittable, `${defended.name} ${defended.distance} blocks away`);
      if (up === "look_again") return;
      if (up) return up;
      // 24a2 (fightOn.ts nightBareNow, fightOnKnobs.nightBare; z24f's defend at 896.5 s): at night at the surface with no shield and no
      // armour but a helmet, no defend against a zombie whose cost (fightCost with no shield) leaves less than fleeAt: the group's
      // flight instead (22e's away). Not from inside walls, nor again for a while after one that found no way out (the defend then).
      const bare = !sealedAround(bot) && Date.now() >= this.fleeQuietUntil ? nightBareNow(bot, defended.name, care.night, fleeAt(bot, hostiles)) : null;
      if (bare?.flee) {
        return this.takeOver("flee_group", `${defended.name} ${defended.distance} blocks away: ${bare.why}`, 90000, async (ctx) => {
          const text = await fleeGroup(ctx, { plain: true, digIn: (c, hits) => this.digIntoWall(c, hits, `hit ${hits} times on the group's flight, a mob that strikes at hand, below ground`, false, false, true, true) });
          if (text.startsWith("no way out")) this.fleeQuietUntil = Date.now() + 10000;
          return text;
        });
      }
      const target = defended;
      const why = instead ? `${target.name} ${target.distance} blocks away` : attacker ? `attacked by ${target.name} from ${target.distance} blocks` : wasHit ? `attacked by ${target.name}` : `${target.name} ${target.distance} blocks away`;
      return this.takeOver("defend", why, 25000, async (outer) => {
        // 17c2 (parched.ts boundedByWeakness): ended once the bot is weakened so in it (a parched's arrow), the flight next.
        const weak = boundedByWeakness(outer, { target: target.name, weapon: () => chooseWeapon(bot) });
        // drw2 (drownedReach.ts drownedReachKnobs.shore): a drowned in the water within the sword's reach of the bot on dry land:
        // struck from where the bot stands, never followed (no step, no key).
        if (strikableFromShore(bot, bot.entities[target.id])) {
          try {
            return await strikeFromShore(weak.ctx, target.id);
          } finally {
            weak.stop();
            if (weak.why()) this.choreCutNow = true;
          }
        }
        // 6d: a drowned is fought on land only, not followed into the water (waterThreats.ts).
        const bounded = boundedAgainstDrowned(weak.ctx, target.id);
        const ctx = bounded.ctx;
        // 16i, the owner's word (rearm.ts, swordBreak.ts swordKnobs.rearm, docs/phases/16i.md): the sword broken in the fight, no
        // other weapon carried and a sword to be made: the fight broken off, a short sprint out of the mobs' reach, the sword
        // made and taken, the fight on. The line: on with the bare hand (16b's "stay": 15 to 18 hits on a blaze).
        const broken = boundedBySwordBreak(ctx);
        const began = Date.now();
        try {
          let text: string;
          try {
            text = await this.defendFight(broken.ctx, target, armed, DEFEND_FIGHT_MS);
          } catch (error) {
            // drw2: the fight on land at a drowned stopped as it went back into the water (6d's bound above), in the sword's reach
            // still: struck on from where the bot stands, never followed, in place of the end "not gone after".
            if (ctx.signal.aborted && !weak.ctx.signal.aborted && strikableFromShore(bot, bot.entities[target.id])) return `${String(ctx.signal.reason)}; ${await strikeFromShore(weak.ctx, target.id)}`;
            if (!broken.broke() || ctx.signal.aborted) throw error;
            text = "the fight broken off";
          } finally {
            broken.stop();
          }
          const broke = broken.broke() ?? broken.check();
          if (!broke || ctx.signal.aborted) return text;
          return `${text}; ${await this.rearmAndFightOn(ctx, target, broke, began + DEFEND_FIGHT_MS + 3000)}`;
        } finally {
          bounded.stop();
          weak.stop();
          // 17c2: ended by the Weakness, the flight at the next tick, no quiet half second (react's finally).
          if (weak.why()) this.choreCutNow = true;
        }
      }, target.id);
    }

    // 11h, the owner's word (2026-11-26): MINECRAFT 1.21.11 VERSION WORKAROUND, removable when a version no longer needs it
    // (dragonSight.ts says why and how to check). The dragon keeps its first sight check of a player for good: hidden at its
    // first sitting (g3lean1-s1: in a pit 27 out), the bot was never targeted again. At its landings before that first look
    // the program is cut and the bot shown to it in the open within its scan's 20 (not the portal fight: it waits so).
    const show = showWanted(bot, this.host.activity);
    if (show) return this.takeOver("show_to_dragon", show.why, SHOW_MS, (ctx) => showToDragon(ctx));

    // The body's meal's reading (its routine below), read before the turn toward a sound (27d).
    // 8i: a witch's poison with the bar under 20 (witch.ts witchPoisonToCome): a full bar with saturation heals 1 every
    // half second, faster than Poison I takes (1 every 1.25 s); under 20 the healing is 1 in 4 s.
    const witchPoison = witchPoisonToCome(bot);
    const hungry = bot.food <= EAT_AT_FOOD || (bot.health < EAT_WHEN_HURT_BELOW_HEALTH && bot.food < 20) || (bot.health < 20 && bot.food < HEALS_FROM_FOOD) || (bot.food < 20 && witchPoison > 0);
    // 17i2 (smallCubes.ts letBeKnobs.start, off): a small cube let be would keep no meal from beginning either.
    const lately = recentHits(bot, MEAL_AFTER_HIT_MS).filter((hit) => isMob(bot, hit.id));
    const letBeAtMeal = letBeKnobs.start && hungry && lately.length > 0 ? this.mealLetsBe() : null;
    const struckLately = lately.some((hit) => !letBeAtMeal?.(hit.id));
    // 7l (z1s-s1: health 8 for 90 s at food 16 to 17, 7 rotten flesh and nothing else carried, no meal and no healing):
    // hurt, the bar under 18 and no safe food, the risky food that costs only hunger (food.ts lastResortFood).
    const lastResort = !chooseFood(bot) && bot.health < EAT_WHEN_HURT_BELOW_HEALTH && bot.food < HEALS_FROM_FOOD ? lastResortFood(bot) : null;
    // 16f (deepDark.ts): no meal in a sculk shrieker's reach while its warnings are up (a meal is heard), but a needed one (the
    // bar at 6, or the health at the flight's).
    // pass1 (cityPass.ts cityHoldsMeal): nor on an ancient city's ground within a sculk sensor's hearing, with the same two outs.
    const shriekerHold = bot.food > 6 && bot.health > FLEE_AT_HEALTH && ((deepDarkKnobs.warned && inWarnedReach(bot, bot.entity.position)) || (hungry && cityHoldsMeal(bot)));
    // meal1 (mealStart.ts mealStartKnobs.reach, docs/phases/meal1.md; tobycm9's run 13: in the pearl hunt's fights with an angry
    // enderman at hand 11 meals begun, each cut at the next tick, the blow after each swap back to the sword 1.2 of its 6): no meal
    // begun that its cut ends at once, a known hostile in the sword's reach as the cut reads it (mealReachCut).
    const reachHold = mealStartHeld({ wanted: hungry && !struckLately && !shriekerHold, inReach: () => this.mealReachCut() }) !== null;
    // 5x: burning at low health while a program holds the hand (a bow drawn, a block placed): the meal
    // first (a full bar heals the fire's hurt), the program cut for it, once in 10 s.
    const eatBurning = onFire(bot.entity) && bot.health <= FLEE_AT_HEALTH && bot.food < 20 && this.host.busy && !!chooseFood(bot) && Date.now() >= this.burnMealAgain;
    // 27d (mealTurn.ts mealTurnKnobs.first, docs/phases/27d.md; z27c 241.76 to 241.87: turns toward blazes heard and not seen,
    // one after the other, while the body burned at health 10 to 6 with the bar at 17): a needed meal goes before the turn; one
    // under way is ended, and the tick goes on to the meals as when nothing is heard.
    const mealFirst = mealBeforeTurn({ burnMeal: eatBurning, meal: hungry && !struckLately && !shriekerHold && !reachHold && !!(chooseFood(bot) || lastResort), burning: onFire(bot.entity), health: bot.health, food: bot.food, hurtBelow: EAT_WHEN_HURT_BELOW_HEALTH });
    if (mealFirst) this.endSoundTurn();

    // 12m (mobKnown.ts): a hostile heard and not seen, the head free (between programs or in mc.wait, the hand free, no walk):
    // the body turned toward the sound as a player turns to it, eased (11v's turn); the triggers above see it at a later
    // tick when it is in the open. Nothing is cut for it; a reaction, a program's move or a fight ends it. The chores below
    // wait for its end (a second at most).
    if (!mealFirst && this.soundTurnNow()) return;

    if (eatBurning) {
      this.burnMealAgain = Date.now() + 10000;
      return this.takeOver("eat_burning", `on fire at health ${Math.round(bot.health)}/20 with a program holding the hand`, 8000, async (ctx) => {
        // 12b: the meal that heals (the most saturation), not the smallest for the gap (ghastPin.ts burningMealWanted).
        const r = await eat(ctx, burningMealWanted(bot) ? (chooseFood(bot, false, "saturation") ?? undefined) : undefined);
        return `ate ${r.ate}, hunger bar now ${r.food}/20`;
      });
    }
    // 21b (healFirst.ts healStart, healFirstKnobs.hold and .walls; the owner's word of 2026-12-06: "if e.g. there is no mob in his
    // close surroundings he should eat and heal up and not run around with little health"): low health, no mob near and none
    // shooting: held to heal up before the program or a reflex's walk goes on; in a shooter's sight the roofed walls first.
    const heal = this.healStartNow();
    if (heal) return heal;
    // Eating does not interrupt anything: it waits until no action is using the hand.
    // 6a: not within MEAL_AFTER_HIT_MS of a mob's hit (a player with a zombie on its back fights or runs
    // first), and a mob's hit during the meal ends it (mealCut, in the busy branch above): before, the
    // meal held every reflex while it waited for the hand and ate (up to the consume's 2.5 s and more). Its reading is above
    // the turn toward a sound (27d).
    if (hungry && !struckLately && !shriekerHold && !reachHold && (chooseFood(bot) || lastResort)) {
      const controller = new AbortController();
      const ctx = this.host.context(controller.signal);
      if (ctx.hand.locked) return;
      this.acting = true;
      const meal = { controller, since: Date.now() };
      this.meal = meal;
      // ov1: the meal for the trace's overlay (src/overlay/recorder.ts).
      tellTrace(bot, "meal_start", { food: bot.food });
      let ate: string | null = null;
      let why = "";
      // 12b (z11e-s1: a melon slice at food 19 and health 9.5 while burning 1 a second, the healing at a full bar run on its
      // saturation of 1.2): burning with the health falling at 14 or under, the meal that heals, the most saturation carried
      // (cooked meat), not the smallest for the gap (8z's rule; this is its one exception, ghastPin.ts burningMealWanted).
      // 17j (burnMeal.ts lavaMealWhy): burning after the lava, the most saturating too, the health falling or not.
      const burnMeal = !lastResort && witchPoison <= 0 ? (burningMealWanted(bot) ?? lavaMealWanted(bot, true)) : null;
      try {
        // 8i: a witch's poison, the food with the most saturation (food.ts chooseFood "saturation").
        const result = await eat(ctx, lastResort ?? (witchPoison > 0 || burnMeal ? chooseFood(bot, false, "saturation") ?? undefined : undefined));
        ate = result.ate;
        this.host.addEvent("eat", `ate ${result.ate}, hunger bar now ${result.food}/20${lastResort ? ": nothing safe to eat, hurt with the bar under 18 (no healing from there)" : burnMeal ? `: ${burnMeal}` : ""}`);
      } catch (error) {
        // not possible right now (or cut by a hit); the next tick tries again. 27c (food.ts mealWhyKnobs): why, for the trace.
        why = mealEndWhy(controller.signal.aborted ? controller.signal.reason : null, error);
      } finally {
        tellTrace(bot, "meal_end", mealWhyKnobs.trace && ate === null ? { ate, why } : { ate });
        // A cut meal let go of the reflexes already (the fight may have begun).
        if (this.meal === meal) {
          this.meal = null;
          this.acting = false;
          this.quietUntil = Date.now() + 1000;
        }
      }
      return;
    }

    // lip1 (runLip.ts; Toby in the owner's own world, 2026-12-11: the water of its portal's cast held it at a lava lake's lip
    // for two and a half minutes, every walk of the model's refused, until it went in): a body nobody steers in water whose
    // run carries it into lava, for RUN_HELD_MS: out of the run by itself, on foot against it, else over blocks set into the
    // lava at the lip. Between programs and into one (its dig or wait there is cut). Not with a mob in the sword's reach (the
    // fight where it stands: the guard's sneak holds the body at the lip), nor soon after a try that did not get out.
    const carried = Date.now() >= this.runQuietUntil && !this.mobInSwordReach() ? carriedToLava(bot) : null;
    if (!carried) this.runHeld = null;
    else {
      const t = Date.now();
      // Read anew after a gap (a reaction ran meanwhile): the count from now.
      this.runHeld = this.runHeld && t - this.runHeld.last <= 4 * TICK_MS ? { since: this.runHeld.since, last: t } : { since: t, last: t };
      if (t - this.runHeld.since >= RUN_HELD_MS) {
        this.runHeld = null;
        // The way out looked for before the body is taken: with none (walls round the run, no block carried) a reaction would
        // only cut the dig or the build the model gets out by. The model is told (once in RUN_SAY_MS), the look again later.
        const none = noWayOutOfRun(bot, carried);
        if (!none) {
          return this.takeOver("leave_run", leaveRunWhy(carried), LEAVE_RUN_MS, async (ctx) => {
            const text = await leaveRun(ctx);
            if (!text.startsWith("out of")) this.runQuietUntil = Date.now() + RUN_QUIET_MS;
            return text;
          });
        }
        this.runQuietUntil = t + RUN_LOOK_MS;
        if (t - this.runNoWaySaidAt >= RUN_SAY_MS) {
          this.runNoWaySaidAt = t;
          this.host.addEvent("leave_run", none);
        }
      }
    }

    // A build in the background (the Windows rounds' BuildTools, src/body/holds.ts) has the bot as a
    // program would: the chores between programs below (junk, the cleanup, the gathering, 6k's
    // endermen, the chickens, the cook) wait for its end, and none of them cuts into it; the
    // reflexes above (a fight, a flight, the air, a fall, eating) act as ever, and the build's
    // hands wait for them (Body.settled).
    // wall3 (wallsBeside.ts): the hold in its walls beside the reflexes, below their answers: its end said, or its own work when due.
    const besideHold = this.wallsBesideNow();
    if (besideHold) return besideHold;
    if (idleHeld(bot)) return;
    // hole2, the owner's word of 2026-12-15 (shelterHole.ts quietInHole): in the hole the idle routine dug for the night the
    // chores below wait too, as in a seat (mount1) only what saves the bot begins: Toby's clean_up walked him out of each hole
    // 0.1 to 10 s after the dig-in, five holes in 160 s. The reflexes above act as ever; a task or an order ends the routine,
    // which un-names the hole. shelterKnobs.quiet off: the line before.
    if (quietInHole(bot)) return;

    // 10g, the owner's word (killLoot.ts): a pearl or a rod lying at hand (a fight's drop the reaction could not take, a
    // kill of the model's) picked up between programs and into a program's walk or wait, nothing hostile at hand.
    const lootAtHand = this.choreHeld("pick_up") ? null : killLootWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand: (this.handLock ??= this.host.context(new AbortController().signal).hand) });
    if (lootAtHand) return this.takeOver("pick_up", lootAtHand.why, KILL_LOOT_MS + 2000, (ctx) => pickUpKillLoot(ctx));

    // 15a, the owner's word (netherGold.ts): in the Nether a gold piece is always worn. None worn: one carried goes on, else one
    // is made of the gold carried (the helmet of 5 ingots' worth, else the boots of 4), the gold ore in sight mined first with
    // less; between programs and into a walk, a wait or the Nether's long calls, the bot free; a quiet chore. 15b (the owner's
    // word of 2026-12-01): the golden helmet, the boots only with no pickaxe for the nuggets (netherGold.ts helmetStep).
    const gold = netherGoldWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand: (this.handLock ??= this.host.context(new AbortController().signal).hand) });
    // 15b2: the strip mine's reaction runs longer (netherGold.ts NETHER_GOLD_STRIP_MS).
    if (gold) return this.takeOver("nether_gold", gold.why, gold.limitMs ?? NETHER_GOLD_MS, (ctx) => takeNetherGold(ctx, gold));

    // 5s (junk.ts): the inventory down to 2 free slots or fewer with spoil in it (5m's review r1
    // R060: 576 cobbled deepslate, no free slot for 17 minutes, the obsidian it mined left lying):
    // the spoil thrown out, 128 plain blocks kept (room1b: 192, junk.ts keepBlocksNow), where there is room for it to land out of reach
    // (junk.ts throwYaw: in a 1-wide tunnel it lay at the feet and was picked up again). Only between
    // programs: beside one (between the hand's actions, as eating) a program's own clicks in the
    // inventory came between, and its walk took the bot over what it threw.
    if (!this.host.busy && Date.now() >= this.junkQuietUntil) {
      const junk = junkWanted(bot);
      if (junk) {
        return this.takeOver("junk_out", junk, 15000, async (ctx) => {
          try {
            return await throwOutJunk(ctx);
          } finally {
            this.junkQuietUntil = Date.now() + JUNK_AGAIN_MS;
          }
        });
      }
    }

    // dia1, the owner's word of 2026-12-07 (diamondGear.ts, diamondPlan.ts): the diamonds carried made into gear between programs
    // (the boots, the sword, the chestplate, the leggings, the helmet, the pickaxe, as far as they go), before the room's chore
    // below asks the model what can go: z22a threw 18 diamonds in full iron, its two quiet moments with them given to the early
    // gear's spare pickaxe and the next program. DIAMOND_GEAR=off: the line.
    if (!this.host.busy) {
      const diamonds = this.choreHeld("diamond_gear") ? null : diamondGearWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand: (this.handLock ??= this.host.context(new AbortController().signal).hand) });
      if (diamonds) return this.takeOver("diamond_gear", diamonds.why, DIAMOND_GEAR_MS, (ctx) => makeDiamondGear(ctx, diamonds.plan));
    }

    // 8j (makeRoom.ts): the inventory down to the reserve between programs, after the spoil rule above: the model asked
    // what can go (the task's goal and step, the inventory, the kit), that thrown out at a safe moment where it is not
    // picked up again. Never by guessing: with no model, nothing.
    if (!this.host.busy && Date.now() >= this.roomQuietUntil && Date.now() >= this.junkQuietUntil) {
      const room = roomWantedBetween(bot);
      if (room) {
        return this.takeOver("room", room, 45000, async (ctx) => {
          try {
            return roomWords(await makeRoom(ctx, { asking: "between programs", quiet: true }));
          } finally {
            this.roomQuietUntil = Date.now() + ROOM_AGAIN_MS;
          }
        });
      }
    }

    // After a fight, once nothing is about (5l, the user's cleanup; tidy.ts): down a climb's
    // pillar, and in the Nether the blocks a reaction placed nearby dug back and picked up. Only
    // between programs: a program that runs has the bot (it may walk off the pillar itself).
    // old3b (bruteWalls.ts keepWalls): not the walls round the bot while a brute is within 16.
    if (!this.host.busy && Date.now() >= this.tidyQuietUntil && !this.choreHeld("clean_up") && !wallsKeptFor(bot)) {
      const wanted = tidyWanted(bot);
      if (wanted) {
        return this.takeOver("clean_up", wanted, 30000, async (ctx) => {
          try {
            return await tidyUp(ctx);
          } finally {
            this.tidyQuietUntil = Date.now() + TIDY_AGAIN_MS;
          }
        });
      }
    }

    // 14m, the owner's word (endExit.ts): the dragon dead in the End run (the exit portal in the middle lit), home through
    // it as a speedrun ends, unless the task names more to do in the End; between programs and into a program's walk or
    // wait, whatever the model does next; a quiet chore (a hurt or a mob at hand cuts it), tried again after a failure.
    const exit = endExitWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand: (this.handLock ??= this.host.context(new AbortController().signal).hand) });
    if (exit) return this.takeOver("end_exit", exit.why, EXIT_REACTION_MS, (ctx) => goHome(ctx));

    // What a fight left on the ground (5l, the user's note; loot.ts): blaze rods, pearls and the
    // goal's items near and recent, picked up once nothing is about, between programs (after a
    // reflex's fight too: it interrupted the program, the next one waits for this).
    if (!this.host.busy && Date.now() >= this.gatherQuietUntil && !this.choreHeld("gather")) {
      const wanted = gatherWanted(bot);
      if (wanted) {
        return this.takeOver("gather", wanted, 60000, async (ctx) => {
          try {
            // 9q (the coordinator's review of z9n-s1's fix): its walks to items judged by the cave walk guard (bareCave.ts),
            // as the model's are: out of full gear or without food, no walk into an open cave for an arrow or anything else
            // lying there, none deeper in the cave it is in (the trial merge's "drop 1": 6.5 across and 4 down for an arrow).
            return await gatherLoot(caveWalkGuard(ctx));
          } finally {
            this.gatherQuietUntil = Date.now() + GATHER_AGAIN_MS;
          }
        });
      }
    }

    // 13f, the owner's word (2026-11-28: after every boat ride the boat is picked up again): a boat or its drop a ride left
    // (the take-back cut, its drop drifted off; boatBack.ts), fetched between programs once it is safe.
    if (!this.host.busy && Date.now() >= this.boatBackQuietUntil) {
      const left = boatBackWanted(bot);
      if (left) {
        return this.takeOver("boat_back", left.why, BOAT_BACK_MS, async (ctx) => {
          try {
            return await fetchBoatBack(ctx, left.left);
          } finally {
            this.boatBackQuietUntil = Date.now() + BOAT_BACK_AGAIN_MS;
          }
        });
      }
    }

    // 6k, the owner's word (endermen.ts): every enderman met on the way taken on for its pearl, one at
    // a time, armed, well and with nothing else about; between programs and into a walk or a wait. 11l: only in an End
    // run (bowLock.ts isEndRun); a boat a trap left is fetched in any task. 16r, the owner's word: into every program's call
    // but NEVER_CUT's (endermen.ts), mc.pearlHunt while its own judge does not take them (before a forest is reached).
    const hand = (this.handLock ??= this.host.context(new AbortController().signal).hand);
    const enderman = endermenWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (enderman) return this.takeOver("endermen", enderman.why, ENDERMAN_HUNT_MS, (ctx) => huntEnderman(ctx, enderman), enderman.target);
    // 14h, the owner's word (netherFoodWatch.ts: "first hoglins or e.g. stews"): under 16 meals in the Nether the food at hand
    // taken by the body, a lone hoglin by 6o's rules (its porkchops cooked) or a mushroom stew; between programs and into a
    // walk, a wait or the Nether's long calls (the hunt, the searches), the bot free.
    // peace1 (peace.ts): not on peaceful, where the bar does not drop.
    const netherFood = peacefulNow(bot) ? null : netherFoodWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (netherFood) return this.takeOver("nether_food", netherFood.why, NETHER_FOOD_MS, (ctx) => takeNetherFood(ctx, netherFood), netherFood.what === "hoglin" ? netherFood.id : undefined);
    // 6p, the owner's word (nightBed.ts): at night at the surface, with a bed carried, the makings of one (3
    // wool of one colour and 3 planks) or the body's own bed near, the bot sleeps the night away when no
    // monster is near: between programs, and into a program's wait or walk.
    // pass1 (cityPass.ts): not on an ancient city's ground (a bed set there is heard).
    const bed = cityHoldsChores(bot) ? null : bedWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (bed) return this.takeOver("sleep", bed.why, BED_REACTION_MS, (ctx) => sleepTheNight(ctx, bed));
    // 6p: unarmed at night at the surface (caution.ts), and no bed to sleep the night away in (above): a
    // sword made from what is carried between programs, before a mob comes (by day only as a mob comes).
    // Looked at every few seconds; not again for a while after one that failed.
    if (!this.host.busy && care.night && !armed && Date.now() >= this.armAgainAt && Date.now() >= this.armLookAt && !this.choreHeld("arm_up")) {
      this.armLookAt = Date.now() + ARM_LOOK_MS;
      const plan = armingPlan(bot);
      if (plan) {
        return this.takeOver("arm_up", `no weapon, ${care.words}: a ${plan.sword} made from what is carried, before a mob comes`, 20000, (ctx) => this.armUpCounted(ctx, plan));
      }
    }
    // 10t, the owner's word (bucketFill.ts): the water bucket is the basic kit: an empty bucket alone filled at still water
    // in sight, between programs and into a program's walk or wait (never its own bucket work, never the cast).
    const fill = bucketFillWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (fill) return this.takeOver("fill_bucket", fill.why, BUCKET_FILL_MS, (ctx) => fillBucket(ctx, fill));
    // 14d, the owner's word (legLogs.ts): on the End run's leg to the stronghold a few logs off a tree in sight, for a
    // table, sticks, a pickaxe and arrows; between programs and into a program's walk or wait.
    const logs = this.choreHeld("leg_logs") ? null : legLogsWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (logs) return this.takeOver("leg_logs", logs.why, LEG_LOGS_MS, (ctx) => fetchLegLogs(ctx, logs, logs.forWhat));
    // endbow2, the owner's word (legGravel.ts, gravelKit.ts): in the End run from the stronghold's place reckoned, with fewer
    // than 8 flint and gravel together, gravel in sight near the way taken up to the 8; between programs and into a walk or wait.
    const gravel = this.choreHeld("leg_gravel") ? null : legGravelWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (gravel) return this.takeOver("leg_gravel", gravel.why, LEG_GRAVEL_LIMIT_MS, (ctx) => fetchLegGravel(ctx, gravel));
    // 14s, the owner's word (digOut.ts): below ground in the overworld with no pickaxe and nothing to make one, up to the
    // surface by hand (gatherFood's climb), not round the cave; between programs and into a program's walk or wait.
    const digUp = this.choreHeld("dig_out") ? null : digOutWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (digUp) return this.takeOver("dig_out", digUp.why, DIG_OUT_MS, (ctx) => digOut(ctx));
    // 7f (earlyGear.ts): what a player does early, between programs once nothing is about: armour and a shield carried
    // put on, the first shield made of an iron ingot, leather pieces for the empty slots (four runs died bare in caves).
    const gear = this.choreHeld("early_gear") ? null : earlyGearWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (gear) return this.takeOver("early_gear", gear.why, EARLY_GEAR_MS, (ctx) => makeEarlyGear(ctx, gear.plan));
    // 7a (betterSword.ts): the better sword from what is carried, between programs once nothing is about: iron (or
    // diamonds) beyond what the kit still missing needs (z1m-s1 died at 86 min with a stone sword and 11 iron carried).
    const sword = this.choreHeld("better_sword") ? null : betterSwordWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (sword) return this.takeOver("better_sword", sword.why, BETTER_SWORD_MS, (ctx) => makeBetterSword(ctx, sword.plan));
    // 16i, the owner's "Yes, make a sword" (rearm.ts axeSwordWanted, swordKnobs.axeSword): an axe and no sword, a sword to be
    // made of what is carried: made in the quiet moment; the axe only bridges until then.
    const axeSword = axeSwordWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (axeSword) return this.takeOver("make_sword", axeSword.why, MAKE_SWORD_MS, (ctx) => makeAxeSword(ctx, axeSword.plan));
    // endbow2, the owner's word (spiders.ts): in the End run from the stronghold's place reckoned, with no bow and fewer than 3
    // string, a spider in sight killed for its string as the endermen and the chickens are: one alone, armed and well.
    const spider = spidersWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand });
    if (spider) return this.takeOver("spiders", spider.why, SPIDER_HUNT_MS, (ctx) => huntSpider(ctx, spider), spider.target);
    // 6f, the owner's word (chickens.ts): every chicken round about killed for its feathers and its
    // meat, between programs, and cutting into a program's walk or wait for one close by. 11l: only in an End run.
    const chickens = chickensWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand: (this.handLock ??= this.host.context(new AbortController().signal).hand) });
    if (chickens) return this.takeOver("chickens", chickens.why, CHICKEN_HUNT_MS, (ctx) => huntChickens(ctx, { cut: chickens.cut }));

    // 6j, the owner's word (cook.ts): raw meat carried is cooked by the body, between programs (and a walk
    // that leaves a load is cut once to pack it up), never with a mob about.
    const cook = this.choreHeld("cook") ? null : cookWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand: (this.handLock ??= this.host.context(new AbortController().signal).hand) });
    if (cook) return this.takeOver("cook", cook.why, cook.limitMs ?? COOK_REACTION_MS, (ctx) => cookWhileSafe(ctx, cook));
  }

  /**
   * 16o, the owner's word (passageFight.ts stuckInPassage, docs/phases/16o.md): the cornered break-off's climb (`climb`, the
   * pillar and its otherwise) watched every 100 ms; once a mob of the plain melee kind stands in the bot's own column (under
   * 12; on top of the pillar none is in it) the climb is cut and that mob fought with what the bot has (the defend's fight).
   */
  private async climbUnlessStuck(ctx: ActionContext, climb: (ctx: ActionContext) => Promise<string>): Promise<string> {
    const { bot } = this.host;
    const inner = new AbortController();
    const onAbort = (): void => inner.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", onAbort, { once: true });
    let stuck: EntityInfo | null = null;
    const watch = setInterval(() => {
      if (inner.signal.aborted || !bot.entity) return;
      stuck = this.stuckNow(knownHostiles(bot, ATTACKER_RANGE), false);
      if (stuck) inner.abort(`the ${stuck.name} in the bot's own column`);
    }, 100);
    let text: string;
    try {
      text = await climb({ ...ctx, signal: inner.signal });
    } catch (error) {
      if (ctx.signal.aborted || !stuck) throw error;
      text = "";
    } finally {
      clearInterval(watch);
      ctx.signal.removeEventListener("abort", onAbort);
      stopNavigation(bot);
      for (const control of ["forward", "back", "left", "right", "sprint", "jump"] as const) bot.setControlState(control, false);
    }
    const found = stuck as EntityInfo | null;
    if (!found) return text;
    const cut = `${text ? `${text}; ` : ""}the climb cut: the ${found.name} in its own cell at health ${Math.round(bot.health)}/20 (stuck)`;
    return `${cut}: fought with the ${chooseWeapon(bot)}: ${await this.defendFight(ctx, found, true, PASSAGE_FIGHT_MS - 2000)}`;
  }

  /**
   * 20e3 (pickaxeFight.ts readPickaxeFoes): the pickaxe's read of `hostiles` (nearest first) with the tick's `canHurt` (a spider
   * seen by a side of its box too, as 7r's), or null with a weapon carried. The mineshaft and a sword to be made asked only when
   * the read needs them.
   */
  private pickaxeReadNow(hostiles: EntityInfo[], canHurt: (e: EntityInfo) => boolean): PickaxeRead | string | null {
    const { bot } = this.host;
    const weapon = chooseWeapon(bot);
    if (weapon || !bot.entity) return null;
    const feet = bot.entity.position.floored();
    return readPickaxeFoes(
      hostiles,
      {
        weapon,
        // 20e4 (pickaxeFight.ts standPickaxe): a stone pickaxe when one is carried, the iron or diamond one kept.
        pickaxe: standPickaxe(Object.keys(countInventory(bot.inventory.slots))),
        swordPossible: () => swordPossible(bot),
        mineshaft: () => mineshaftNear((x, y, z) => bot.blockAt(new Vec3(x, y, z))?.name, feet)
      },
      (e) => canHurt(e) || (SPIDERS.has(e.name) && !!bot.entities[e.id] && spiderInSight(bot, bot.entities[e.id])),
      (e) => SHOOTERS.has(e.name) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position)
    );
  }

  /**
   * 20e3 (pickaxeFight.ts): 7r's stand (spiderPair.ts standAgainstPair) with the read's pickaxe and its own read again between the
   * strikes: the shield up facing the nearest until one is in reach, then the shield rule, at any health, until none is left,
   * none comes, the read refuses (a creeper, a shooter, another kind, a sword made) or PAIR_STAND_MS.
   */
  private pickaxeStand(why: string, read: PickaxeRead): Promise<void> {
    const { bot } = this.host;
    const canHurt = (e: EntityInfo): boolean => {
      const entity = bot.entities[e.id];
      return !!entity && (entityInReach(bot, entity).ok || entityInSight(bot, entity));
    };
    const again = (): Parameters<typeof standAgainstPair>[2] => ({
      weapon: read.pickaxe,
      read: () => {
        const r = this.pickaxeReadNow(knownHostiles(bot, FLEE_DISTANCE), canHurt);
        if (r === null) return "a weapon carried";
        return typeof r === "string" ? r : { spiders: r.foes, beside: null, need: 0, why: r.why };
      }
    });
    return this.takeOver("fight_close", why, PAIR_STAND_MS + 2000, async (ctx) => {
      this.pickStanding = true;
      try {
        return await standAgainstPair(ctx, PAIR_STAND_MS, again());
      } finally {
        this.pickStanding = false;
      }
    }, read.foes[0].id);
  }

  /**
   * 21b K1 (healFirst.ts healStart; the owner's word of 2026-12-06): the hold to heal up when it begins now, else null. Low health
   * (healFirstKnobs.below, the poison's still to come counted as lost), no known hostile within HEAL_CLEAR, no mob's hit within
   * MEAL_AFTER_HIT_MS, not burning, steady on the ground, not in the blaze cage (21a's rules), not in the End with the dragon alive,
   * something to heal on: in the open heal_up (the meal by the gap rule, else the stand on the bar's saturation, to
   * healFirstKnobs.upTo); in a shooter's sight the roofed walls where they close with no cell held, then the low hold in them.
   */
  private healStartNow(): Promise<void> | null {
    const { bot } = this.host;
    if (!healFirstKnobs.hold || !bot.entity || bot.health <= 0) return null;
    const health = bot.health - poisonToCome(bot);
    if (health >= healFirstKnobs.below || Date.now() < this.healQuietUntil) return null;
    const read = this.healRead();
    const dimension = normalizeDimension(bot.game?.dimension);
    const dragon = dimension === "the_end" && Object.values(bot.entities).some((e) => e.name === "ender_dragon" && !isDead(bot, e));
    const elsewhere = cagePhase(bot) !== null ? "the blaze cage" : dragon ? "the dragon fight" : this.host.activity.portalFight ? "the portal fight" : golemFight(bot) ? "the iron golem's fight" : null;
    const entity = bot.entity as unknown as { onGround: boolean; isInWater?: boolean; isInLava?: boolean };
    const steady = !!entity.onGround && !entity.isInWater && !entity.isInLava && !eyesInWater(bot) && !(bot as unknown as { vehicle?: unknown }).vehicle;
    const plan = read.shooterSees && healFirstKnobs.walls && !sealedAround(bot) ? wallPlanOf(bot) : null;
    const wallsClose = !!plan && plan.canClose && plan.held === 0 && carriedWallBlocks(bot) >= BUNKER_BLOCKS;
    const start = healStart({
      health,
      food: bot.food,
      canEat: chooseFood(bot) !== null,
      nearest: read.nearest,
      shooterSees: read.shooterSees,
      hitLately: recentHits(bot, MEAL_AFTER_HIT_MS).some((hit) => isMob(bot, hit.id)),
      burning: onFire(bot.entity),
      steady,
      elsewhere,
      calls: this.host.busy ? callsInFlight(bot) : [],
      wallsClose,
      now: Date.now(),
      quietUntil: this.healQuietUntil,
      // 22e4 (healFirstKnobs.witch): a known witch in sight within 16, none of the hold's.
      witch: read.witch,
      // 22e6 (healFirstKnobs.full, .poison): the health itself (no hold where it is at upTo already); a witch's poison on (8i's meal's).
      plain: bot.health,
      witchPoison: read.witchPoison
    });
    if (!start) return null;
    if (start.how === "walls") {
      return this.takeOver("break_off", start.why, LOW_HOLD_MS + LOW_HOLD_SLACK_MS, async (ctx) => {
        const walled = await this.lowWallsHeld(ctx);
        if (!walled || !sealedAround(bot)) this.healQuietUntil = Date.now() + HEAL_QUIET_MS;
        return walled ?? "no walls could close here";
      });
    }
    return this.takeOver("heal_up", start.why, HEAL_HOLD_MS + 5000, async (ctx) => {
      const held = await healHold(ctx, () => this.healRead(), () => !!bot.entity && onFire(bot.entity));
      if (!held.again) this.healQuietUntil = Date.now() + HEAL_QUIET_MS;
      return held.text;
    });
  }

  /**
   * 21b K1: what the hold reads at each step: the nearest known hostile, a shooter's sight or a shot on its way, a mob's hit since.
   * 22e4: a known witch in sight within WITCH_SIGHT (witchThrowingKnown, the witch branch's own read), its distance.
   * 22e6: a witch's poison on (witch.ts witchPoisoned, 9e's read: poisoned with a witch about within 60 s).
   */
  private healRead(): HealRead {
    const { bot } = this.host;
    const known = knownHostiles(bot, FLEE_DISTANCE);
    return {
      nearest: known.length ? Math.min(...known.map((e) => e.distance)) : null,
      shooterSees: !!shooterSeeing(bot) || !!shotComing(bot, false, (e) => mobKnown(bot, e)),
      hitSince: (since) => recentHits(bot, Date.now() - since + 1).filter((h) => h.t >= since && isMob(bot, h.id)).pop()?.name ?? null,
      witch: this.witchThrowingKnown()?.distance ?? null,
      witchPoison: witchPoisoned(bot)
    };
  }

  /**
   * 21b K2 (healFirst.ts lowNoMeleeWay, healFirstKnobs.noMelee; the owner's word of 2026-12-06: "not into melee with little
   * health ... always wall in first when nothing else works, and heal, whatever rules there are for the mobs in question"):
   * at low health (fleeAt), where the line would fight `foe` at hand: up a pillar out of reach where it is not on the bot yet and
   * the pillar holds (pillarUp.ts), else the roofed walls where they close with no cell held and the low hold in them till healed.
   * Null where neither can be had: the fight as before.
   */
  private lowNoMelee(why: string, foe: { id: number; name: string; distance: number }, hostiles: EntityInfo[]): Promise<void> | null {
    const { bot } = this.host;
    if (!healFirstKnobs.noMelee || !bot.entity) return null;
    const low = bot.health <= fleeAt(bot, hostiles);
    if (!low) return null;
    const sealed = sealedAround(bot);
    // Not from one on the bot, not under a ceiling to dig first (healFirst.ts pillarBegins), not from a wither skeleton coming within 6
    // (14k2's rule, witherPillarRead; its first look counts as not yet).
    const pillarOk = Date.now() >= this.lowPillarQuietUntil && foe.distance > CLIMB_ONLY_BEYOND && this.witherPillarRead(foe) === "climb" && pillarBegins(foe.distance, pillarPlanOf(bot));
    const plan = sealed ? null : wallPlanOf(bot);
    const way = lowNoMeleeWay({ low, sealed, foeAt: foe.distance, pillarOk, blocks: carriedWallBlocks(bot), need: BUNKER_BLOCKS, wallsClose: !!plan?.canClose, held: plan?.held ?? 0, foe: foe.name });
    if (!way) return null;
    if (way === "pillar") return this.lowPillar(`${why}: no melee at low health, up a pillar out of its reach`, foe.id);
    // 22e4 (healFirst.ts spiderEndFirst, healFirstKnobs.spiderEnd; 22e2's open question 8): from spiders, 20a's dead end away from
    // them first where the low-health flight reads one now (they climb: walls begun with them at hand have one in the work); the
    // walls where the bot stands only where none is.
    const end = way === "walls" && healFirstKnobs.spiderEnd && SPIDERS.has(foe.name) ? deadEndAtHand(bot) : null;
    if (end && spiderEndFirst({ way, foe: foe.name, foeAt: foe.distance, clear: end.end.clear })) {
      return this.spiderEndFlight(`${why}: no melee at low health, no walls with a spider at them: the flight to a dead end away from them first (${deadEndWords(end)}, its far end ${end.end.clear} from them)`, foe.id);
    }
    return this.takeOver("break_off", `${why}: no melee at low health, walled in with a roof to heal`, LOW_HOLD_MS + LOW_HOLD_SLACK_MS, async (ctx) => (await this.lowWallsHeld(ctx)) ?? "no walls could close here", foe.id);
  }

  /**
   * 22e4 (healFirst.ts spiderEndFirst): the low-health flight to 20a's dead end read at its first pick (fleeToRefuge: the walk to its
   * far end under 22e2's away rule, the walls there and the low hold in them, wallsAtDeadEnd), as the low-health branch's own flight
   * runs it (17e's cave lock, 20a's dig-in when hit on the way or held), with no way back along the trail first (the dead end is the
   * point: fleeWith's retreat would run before it).
   */
  private spiderEndFlight(why: string, target: number): Promise<void> {
    const { bot } = this.host;
    return this.takeOver("flee", why, PILLAR_REACTION_MS + 15000, async (ctx) => {
      const lock = caveLockOf(ctx);
      const from = bot.entity.position.clone();
      const ran = await flee(lock.ctx, null, this.rewind, SAFE_DISTANCE, (c, hits) => this.digIntoWall(c, hits, `hit ${hits} times on the way with a mob that strikes at hand, below ground`, false, false, true, true));
      const walled = flightWayKnobs.dig && !!bot.entity && sealedAround(bot);
      const held = walled ? "" : await this.heldOutOfCave(ctx, lock, from);
      const dug = held || walled ? "" : await this.digInAfterFlight(ctx, from);
      if (dug) return `${ran}; ${dug}`;
      return `${ran}${held ? `; ${held}` : ""}; ${await recover(ctx)}`;
    }, target);
  }

  /** 21b (K2, K3): 14k2's coming rule (witherClimb.ts witherClimbRead) for the pillar from a wither skeleton; any other kind "climb". */
  private witherPillarRead(foe: { id: number; name: string; distance: number }): "climb" | "look_again" | "none" {
    if (foe.name !== "wither_skeleton") return "climb";
    return witherClimbRead(foe.distance, this.closing.looks(foe.id), this.closing.coming(foe.id));
  }

  /** 21b (K1, K2): lowWallsHere with the next program held for its hold (holdingLow, as 7r's). */
  private async lowWallsHeld(ctx: ActionContext): Promise<string | null> {
    this.lowWalls = true;
    try {
      return await lowWallsHere(ctx);
    } finally {
      this.lowWalls = false;
    }
  }

  /**
   * wolf1b (wolfPack.ts wolfAnswer, wolfPackKnobs): at low health with only angry wolves about that can hurt the bot (within the
   * stand's 10; no other mob that can, no shooter in sight within 16): the stand against the nearest (loneFast.ts standAgainst, any
   * sword) or the pillar out of their reach (lowPillar: fought from its top); null for the line's answers below.
   */
  private wolvesLowNow(why: string, hostiles: EntityInfo[], hittable: (e: EntityInfo) => boolean): Promise<void> | null {
    const { bot } = this.host;
    if (!wolfPackKnobs.on || !bot.entity) return null;
    const shooterSees = (e: EntityInfo): boolean => SHOOTERS.has(e.name) && e.distance <= 16 && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position);
    const able = hostiles.filter((e) => e.name !== "ender_dragon" && ((e.distance <= 10 && hittable(e)) || shooterSees(e)));
    const wolves = able.filter((e) => e.name === "wolf");
    if (wolves.length === 0) return null;
    const nearest = wolves.reduce((a, b) => (b.distance < a.distance ? b : a));
    const weapon = chooseWeapon(bot);
    // The pillar only where none is on the bot yet (wolfPackKnobs.climbBeyond) and no ceiling is to be dug first (21b's plan rule).
    const plan = pillarPlanOf(bot);
    const pillarOk = Date.now() >= this.lowPillarQuietUntil && nearest.distance > wolfPackKnobs.climbBeyond && plan.ok && plan.dig.length === 0;
    const answer = wolfAnswer({ wolves: wolves.length, others: able.length - wolves.length, sword: !!weapon && weapon.endsWith("_sword"), pillarOk });
    if (!answer || !this.mayReact(nearest.id)) return null;
    const count = wolves.length === 1 ? "a lone wolf" : `${wolves.length} wolves`;
    if (answer === "pillar") return this.lowPillar(`${why}: ${count}, which outrun a flight: up a pillar out of their reach, fought from its top`, nearest.id);
    return this.takeOver("fight_close", `${why}: ${count}, which outrun a flight: fought where it stands`, LONE_FAST_MS, (ctx) => standAgainst(ctx, nearest.id, LONE_FAST_MS - 2000), nearest.id);
  }

  /** 21b (K2, K3): up a pillar out of their reach (pillarUp.ts pillarOutOfReach: 4 from wither skeletons, held on top, down when they are gone). */
  private lowPillar(why: string, target: number): Promise<void> {
    const { bot } = this.host;
    return this.takeOver("pillar_up", why, PILLAR_REACTION_MS, async (ctx) => {
      const up = await pillarOutOfReach(ctx, { near: FLEE_DISTANCE });
      // Not up, or held on top with them still below: the program and the other reflexes have the bot for a while (no hold on top for ever).
      const still = knownHostiles(bot, ATTACKER_RANGE).some((e) => NO_SHIELD_PILLAR_PROOF.has(e.name));
      if (!up.up || still) this.lowPillarQuietUntil = Date.now() + HEAL_QUIET_MS;
      return up.up ? up.text : `${up.text}; ${await recover(ctx)}`;
    }, target);
  }

  /**
   * 21b K3 (healFirst.ts noShieldPillarWanted, healFirstKnobs.noShieldPillar; the owner's word: "no shield [should] also go into the
   * decision against the Nether mobs ... rather flee or build up instead of melee"): no shield carried, in the Nether,
   * every mob that can hurt the bot within ATTACKER_RANGE a pillar-proof Nether striker, the pillar plan holding with no ceiling to
   * dig: up a pillar rather than the defend's melee or the group's flight, at any health; never from one on the bot already (within
   * CLIMB_ONLY_BEYOND: it hits the climb all the way up, at any health; heal21b.itest.ts z21g's first fix arm: a climb begun with one
   * 2.2 off under a ceiling, 1 of 4 climbed in 7 s and 6 blows): there the group's flight on the lowered bar, or the defend.
   */
  private noShieldPillarNow(hostiles: EntityInfo[], hittable: (e: EntityInfo) => boolean, why: string): Promise<void> | "look_again" | null {
    const { bot } = this.host;
    if (!healFirstKnobs.noShieldPillar || !bot.entity || Date.now() < this.lowPillarQuietUntil || carriesShield(bot) || sealedAround(bot)) return null;
    const dimension = normalizeDimension(bot.game?.dimension);
    if (dimension !== "the_nether") return null;
    const near = hostiles.filter((e) => e.distance <= ATTACKER_RANGE && !NO_MELEE.has(e.name) && hittable(e));
    if (near.length === 0) return null;
    const nearest = near.reduce((a, b) => (b.distance < a.distance ? b : a));
    if (nearest.distance <= CLIMB_ONLY_BEYOND) return null;
    if (!noShieldPillarWanted(near.map((e) => e.name), false, dimension, pillarBegins(nearest.distance, pillarPlanOf(bot)))) return null;
    // 14k2's rule (witherClimb.ts witherClimbRead, the owner's questions 84 and 85): not from a wither skeleton coming within 6; one
    // whose coming is not read yet is looked at once more (nothing this tick), as climb_away does.
    const wither = near.filter((e) => e.name === "wither_skeleton").reduce<EntityInfo | null>((a, b) => (!a || b.distance < a.distance ? b : a), null);
    const read = wither ? this.witherPillarRead(wither) : "climb";
    if (read === "look_again") return "look_again";
    if (read === "none") return null;
    return this.lowPillar(`${why}; no shield: up a pillar out of their reach, not the melee`, nearest.id);
  }

  /**
   * 18e (parched.ts weakStandWalls, parchedKnobs.weakStand, docs/phases/18e.md; the owner's word of 2026-12-03: "for the other
   * fight cases, if e.g. he cannot get away he should fight, otherwise wall himself in if he cannot deal any damage
   * and wait until the weakness is gone"): at a stand where there is no way away (16o's stuck fight, 7l's lone fast striker,
   * 7r's spider pair, 12r's kin, 9m's fight where it was held standing, 12x's lone wither skeleton, the witch with no way round),
   * weakened so that the weapon's hit does no damage at all: 8v's walls (bunker, walls first) where they close all round with no
   * cell held (a mob in one is not struck out of it with a hit of none), the hold in them until the Weakness is gone
   * (waitOutWeakness). Null otherwise: the stand as before, its fight while the hit does damage (the owner's "he should fight").
   */
  private weakNoHarmWalls(why: string, foe: { id: number; name: string }): Promise<void> | null {
    const { bot } = this.host;
    const weapon = chooseWeapon(bot);
    if (!weakStandWalls(foe.name, weapon, weaknessOf(bot)) || sealedAround(bot) || carriedWallBlocks(bot) < BUNKER_BLOCKS) return null;
    const plan = wallPlanOf(bot);
    if (!plan.canClose || plan.held > 0) return null;
    return this.takeOver("break_off", `${why}; ${weakWordsOf(bot, weapon)}: no damage to deal, walled in until the Weakness is gone`, WEAK_WALLS_MS, async (ctx) => {
      const built = await bunker(ctx, { wallsFirst: true });
      if (!sealedAround(bot) || weaknessOf(bot) === 0) return built;
      return `${built}; ${await waitOutWeakness(ctx, () => sealedAround(bot))}`;
    }, foe.id);
  }

  /**
   * 16o (passageFight.ts stuckInPassage): the mob the bot is stuck with, or null: a one-wide passage (walledIn) with only the
   * plain melee kind within ATTACKER_RANGE and a weapon carried, under 12, a mob's box in the bot's own column. `wallsIn`: the
   * walls can go up (7h's back-off, the passage closed with no cell held): the line's.
   */
  private stuckNow(hostiles: EntityInfo[], wallsIn: boolean): EntityInfo | null {
    const { bot } = this.host;
    if (!passageKnobs.stuck || bot.health >= STUCK_BELOW) return null;
    const near = hostiles.filter((e) => e.distance <= ATTACKER_RANGE);
    if (near.length === 0 || !near.every((e) => plainStriker(bot, e)) || chooseWeapon(bot) === null || sealedAround(bot) || !walledIn(bot)) return null;
    const found = stuckInPassage({ health: bot.health, passage: true, wallsIn, feet: feetCellOf(bot), mobs: near.flatMap((e) => stuckMobOf(bot, e)) });
    return found ? (near.find((e) => e.id === found.id) ?? null) : null;
  }

  /**
   * The defend reflex's fight at `target` (its body as it was, a method since 16i so that the rearm fights on with it): off a
   * deadly edge first, silverfish and endermen by their own fights, the shield fight by the mob's kind, else mc.attack's chase.
   */
  private async defendFight(ctx: ActionContext, target: EntityInfo, armed: boolean, ms: number): Promise<string> {
    const { bot } = this.host;
    // 19d5 (docs/phases/19d5.md, rimNoStandKnobs.keep, the owner's word on 19d4's first question): in a cell the rim guard fenced
    // whose fence stands, against a hoglin with a shield, no step out of it at the start (rimFence.ts fencedCellKept). 19d4's pair:
    // off_the_rim's fence held through its fight; the defend after it stepped the bot onto the stand one up, its next blocked push
    // over the rim.
    const kept = fencedCellKept(bot, target);
    // Off a deadly edge first: a hit there is the fall (5i, edge.ts); not with the mob already on the bot.
    const back = kept ? "" : await stepBackFromEdge(ctx, target.position);
    // 8o: silverfish fought where they come, the next at once (silverfish.ts fightSilverfish: no wait for a body).
    if (target.name === "silverfish" && armed) return `${back ? `${back}; ` : ""}${await fightSilverfish(ctx, target.id)}`;
    // The shield by the mob's kind (shield.ts), when one is carried: a wither skeleton between its swings, a shooter between its shots.
    const foe = bot.entities[target.id];
    // 10l (z10a-s5's death on a lava bridge): an enderman by its own fight (endermanFight.ts: the shield up until its
    // blow, the sword at once after; no step on a narrow place, sneak held there), its pearl picked up after.
    if (endermanHere(bot, foe?.name)) return `${back ? `${back}; ` : ""}${await fightEndermanThenPearl(ctx, target.id, ms)}`;
    // 11p (z11a-s7): the shield fight's rim guard after each swing at hand (rimFence.ts): its blocked blows' pushes add up,
    // a fence on the push's side where they carry the bot over a deadly edge (10z's step where no fence can be).
    const weapon = chooseWeapon(bot);
    // 13s (z13g-s7): a blocked blow that came before the fight's guard listens (the last one at the hand-over from the
    // defend before, 0.4 toward the edge; the next 0.53 s into this one, over it): back into the cell first, as off_the_rim
    // after its brace (13d's toTheMiddle; a hoglin's kind whose blocked push carries the bot over, within its reach).
    const inAgain = foe && shieldFightFor(bot, foe) && fenceKnobs.defendInAgain ? await toTheMiddle(ctx, { coming: [target.id], inReachOnly: true, reachWaitMs: 0 }) : "";
    const before = [kept, back, inAgain].filter(Boolean).join("; ");
    // 19d5 (docs/phases/19d5.md, rimNoStandKnobs.defend with .fence, the owner's word on 19d4's fifth question): the guard's fence
    // in the window after the swings of the hoglins at hand (19d4's `early`: the window, the click deadline, the fewest blocks; no
    // trail, so no way back), not 13s's rule and the nearest cell's fence with no click deadline (rimFence11p's defend on 19d4:
    // its fence of 4, 1.7 s of clicks, the hoglin's next blow open during them, over).
    const early = rimNoStandKnobs.fence && rimNoStandKnobs.defend;
    // gap1 (handOver.ts gapKnobs.keepShield; tobycm1 run 42: "it still lives after 3 hits", piglins at hand, the shield down and
    // two hits before the next reaction): a fight that ends by its own rule with the threat at the bot leaves the shield up.
    const keepUp = (): boolean => {
      const keep = gapKnobs.keepShield && this.threatNow() !== null;
      if (keep) {
        keepShield(bot);
        gapTrace("shield kept up");
      }
      return keep;
    };
    const shieldOptions: MeleeShieldOptions = { rimGuard: () => guardTheRim(ctx, { weapon, early }), holdForBlow: (m) => holdForTheBlow(bot, m), pairWait: pairWaitFor(bot), keepUp };
    // 15f2 (witherPair.ts pairFocusKnobs): a wither skeleton in the pair's fight by the owner's focus tactic.
    if (foe && shieldFightFor(bot, foe) && this.focusWanted(target.name)) return `${before ? `${before}; ` : ""}${await this.focusFight(ctx, target.id, weapon, Date.now() + ms, shieldOptions)}`;
    if (foe && shieldFightFor(bot, foe)) return `${before ? `${before}; ` : ""}${(await fightWithShield(ctx, target.id, weapon, ms, shieldOptions)).text}`;
    // 17a (pillagers.ts closeInWanted, the owner's word: "really sprint at it into melee and kill it, not just stand at an edge
    // where he does not reach it"): a pillager with no shield, the chase that closes in (attack's closeIn); one it cannot get to
    // on foot, out of its sight (take_cover's way), not stood at in its bolts.
    if (closeInWanted({ name: target.name, shield: carriesShield(bot) })) {
      try {
        const closed = await attack(ctx, target.id, { timeoutMs: ms, heal: false, closeIn: true });
        return `${back ? `${back}; ` : ""}killed ${closed.killed}`;
      } catch (error) {
        if (ctx.signal.aborted || !(error instanceof ActionError) || error.code !== "unreachable" || !bot.entities[target.id]) throw error;
        return `${back ? `${back}; ` : ""}${error.message}: out of its sight, not stood at; ${await takeCover(ctx, target.id, this.trail.slice())}`;
      }
    }
    // 18d (shooterFight.ts noWayKnobs.defend, the owner's word: "a skeleton there is no way to, he should give up on: not just
    // stand there and let himself be shot"): a skeleton of the kind the chase stands short of with no way on (on a pillar,
    // across a gap, behind lava; attack's noWayMs) given up after NO_WAY_MS, and out of its sight (take_cover's way, the shield
    // beside its walk where one is carried), as the pillager's. One it can get to is fought as before.
    if (noWayKnobs.defend && SKELETON_KINDS.has(target.name)) {
      try {
        const fought = await attack(ctx, target.id, { timeoutMs: ms, heal: false, noWayMs: NO_WAY_MS });
        return `${back ? `${back}; ` : ""}killed ${fought.killed}`;
      } catch (error) {
        if (ctx.signal.aborted || !(error instanceof ActionError) || error.code !== "unreachable" || error.data.noWay !== true || !bot.entities[target.id]) throw error;
        // Its mark (9z's book, asked again of the pathfinder whatever the drop): no defend at it again while no way is found.
        this.outOfReach.note(bot.entities[target.id], "no way to it on foot (the defend's chase stood where the way ends)", true);
        const mark = this.outOfReach.holds(target.id);
        if (mark) mark.covered = true;
        return `${back ? `${back}; ` : ""}${error.message}: out of its sight, not stood at; ${await takeCover(ctx, target.id, this.trail.slice(), SKELETON_EYES)}`;
      }
    }
    const result = await attack(ctx, target.id, { timeoutMs: ms, heal: false });
    return `${back ? `${back}; ` : ""}killed ${result.killed}`;
  }

  /**
   * 16i (rearm.ts): the sword broken in the defend's fight with none other carried: the sword made out of the mobs' reach
   * (rearm), then the fight on at the same mob while it lives within ATTACKER_RANGE (defendFight, until `until`).
   */
  private async rearmAndFightOn(ctx: ActionContext, target: EntityInfo, broke: string, until: number): Promise<string> {
    const { bot } = this.host;
    const plan = armingPlan(bot);
    if (!plan) return `${broke}; no sword to be made now`;
    const made = await this.armUpCounted(ctx, plan, true);
    const foe = bot.entities[target.id];
    if (!foe?.position || isDead(bot, foe)) return `${broke}: ${made}; the ${target.name} dead`;
    const distance = foe.position.distanceTo(bot.entity.position);
    if (distance > ATTACKER_RANGE) return `${broke}: ${made}; the ${target.name} ${distance.toFixed(1)} off: not gone after`;
    const on = await this.defendFight(ctx, { ...target, position: foe.position.clone(), distance: Math.round(distance * 10) / 10 }, true, Math.max(2000, until - Date.now()));
    return `${broke}: ${made}; fought on: ${on}`;
  }

  /** The sword made (armUp.ts); a failure waits before the next try, longer with each in a row (6t). */
  private async armUpCounted(ctx: ActionContext, plan: NonNullable<ReturnType<typeof armingPlan>>, rearmed = false): Promise<string> {
    try {
      // 16i (rearm.ts, swordKnobs.rearm): within REARM_AFTER_BREAK_MS of a weapon broken in the hand, the mobs at hand backed off
      // from first and the sword taken in hand (the owner's "not just stand still right by nearby mobs"; z15b-s2 at
      // 216.53 made its wooden sword with a blaze 1.4 off). Else arm_up as on the line.
      const made = rearmed || (swordKnobs.rearm && brokeLately(ctx.bot)) ? await rearm(ctx, plan) : await armUp(ctx, plan);
      this.armFailures = 0;
      return made;
    } catch (error) {
      this.armFailures += 1;
      this.armAgainAt = Date.now() + armAgainAfter(this.armFailures);
      throw error;
    }
  }

  /** 6j: a reaction starting in place of the one that runs (the creeper's): the old one stopped and let go first. */
  private preempting = false;
  /** stuck1 (reactionLoop.ts): the watch of the chores that circle. */
  private readonly loops = new ReactionLoops();
  /** rloop1 (reactionLock.ts): the watch of the reactions that begin again and again with nothing changed. */
  private readonly locks = new ReactionLocks();
  private async preempt(name: string, why: string, timeoutMs: number, react: (ctx: ActionContext) => Promise<string | void>): Promise<void> {
    // rloop1 (reactionLock.ts): one that waits cuts nothing that is under way.
    if (this.lockHolds(name, why, undefined)) return;
    this.preempting = true;
    let running: Promise<void> | null = null;
    try {
      if (this.meal) {
        this.meal.controller.abort(`${name}: ${why}`);
        this.meal = null;
        this.acting = false;
      }
      if (this.current) {
        this.current.controller.abort(`${name}: ${why}`);
        const old = this.takeover;
        if (old) await Promise.race([old, new Promise((resolve) => setTimeout(resolve, REACTION_GRACE_MS + 500))]);
      }
      if (this.acting || this.current) return;
      running = this.takeOver(name, why, timeoutMs, react, undefined, 250);
    } finally {
      this.preempting = false;
    }
    await running;
  }

  /** No meal for the fire before this (5x). */
  private burnMealAgain = 0;
  /** 16v: the burn meal's next try after one began (a cut one, an empty hand). */
  private burnFirstAgain = 0;
  /** 17j: the walls after the lava not begun again before this. */
  private lavaWallsAgain = 0;
  /**
   * 16v (burnMeal.ts burnMealWhy): why the meal comes first now, or null: burning with the fire's hurt to come at the health
   * (BURN_MARGIN), the bar under 20, food carried; no mob in the sword's reach, not in fire (out_of_fire first), the hand free.
   * 17j (burnMeal.ts lavaMealWhy): burning after the lava, hurt, the bar under 20, food carried: the bar kept full; `beside` a
   * program only this one (the program cut for it, its hand with it).
   */
  private burnMealFirst(beside = false): string | null {
    const { bot } = this.host;
    if (Date.now() < this.burnFirstAgain || !bot.entity) return null;
    const burning = onFire(bot.entity);
    if (!burning || inFire(bot)) return null;
    const hasFood = chooseFood(bot, false, "saturation") !== null;
    const fireWhy = !beside && burnMealKnobs.meal ? burnMealWhy({ burning, health: bot.health, food: bot.food, toCome: fireHurtToComeNow(bot, burning), hasFood }) : null;
    const why = fireWhy ?? lavaMealWhy({ burning, sinceLavaMs: sinceLavaNow(bot), health: bot.health, food: bot.food, hasFood });
    if (!why) return null;
    if (!beside && (this.handLock ??= this.host.context(new AbortController().signal).hand).locked) return null;
    return this.mobInSwordReach() ? null : why;
  }
  /** 16v: a mob the body fights in the sword's reach (a meal waits for the fight, 6a). */
  private mobInSwordReach(): boolean {
    const { bot } = this.host;
    return knownHostiles(bot, DEFEND_RANGE).some((e) => !NO_MELEE.has(e.name) && !LEFT_TO_THE_PROGRAM.has(e.name) && !!bot.entities[e.id] && entityInReach(bot, bot.entities[e.id]).ok);
  }
  /**
   * 17j (burnMeal.ts lavaWallsWhy, the owner's word): the walls while burning after the lava at the low-health branch's own
   * trigger (the health at fleeAt; the nearest hostile within 8, or a shooter's hit from afar), where they can close with carried
   * blocks (wallsCanGoUp "melee"), not walled round already; null otherwise. Its mob and its words.
   */
  private lavaWallsNow(nearest: EntityInfo | undefined, hostiles: EntityInfo[], shotFromAfar: EntityInfo | undefined, sealed: boolean): { id: number; why: string } | null {
    const { bot } = this.host;
    // On the ground (a player walls in standing): in the air a burst's push carries the body where it goes, the walls' wait to
    // land with it (delta16v's pearl drill: begun 0.6 s after a ball's burst threw the bot, it landed in the pool).
    if (!lavaBurnKnobs.walls || sealed || !nearest || Date.now() < this.lavaWallsAgain || !bot.entity || !bot.entity.onGround) return null;
    const burning = onFire(bot.entity);
    const sinceLavaMs = sinceLavaNow(bot);
    if (!burningAfterLava(burning, sinceLavaMs)) return null;
    const mob = nearest.distance <= ATTACKER_RANGE ? nearest : shotFromAfar;
    if (!mob || neverFought(mob.name)) return null;
    const at = fleeAt(bot, hostiles);
    if (bot.health > at) return null;
    const canWall = !sealedAround(bot) && carriedWallBlocks(bot) >= BUNKER_BLOCKS && wallsCanGoUp(bot, "melee");
    const why = lavaWallsWhy({ burning, sinceLavaMs, health: bot.health, fleeAt: at, mob, canWall });
    return why ? { id: mob.id, why } : null;
  }
  /** 6a: the meal the eat reflex has under way (it holds the reflexes while it waits for the hand and eats). */
  private meal: { controller: AbortController; since: number } | null = null;

  /**
   * 13z (z13j-s1, 177.8 min: on the end of its own given-up lava bridge one block wide 21 over the lava sea, a ghast 35 off
   * firing every 3 s; firm_ground stepped the bot off the first shot's burst along the bridge, then early_gear set a table
   * down there and crafted a stone pickaxe, 3 s standing, and the next shot came unanswered: a quiet chore gave way only to
   * a hurt or a mob at hand (8c's choreCut), so the hit came first; its burst took the bridge and threw the bot 3.4 off its
   * side, 26 down into the lava): a quiet chore under way gives way to the ghast's shots a meal gives way to (mealCut): 7n's
   * (blastFloor.ts blastThreat: the shot on its way at a floor its burst takes over a deadly drop or lava, firm_ground
   * next) and 11n's (ghastDodge.ts shotCutsMeal: its open hit's push carries the bot over a deadly edge, the step from it
   * next). Null otherwise, and with the knob off (BLAST_CHORE=off: the line's, the chore runs on through the shot).
   * 10h2 (docs/phases/10h2.md; blastChoreKnobs.stand): and to a shot where its burst takes the stand (choreUnderStand).
   * 9t2 (docs/phases/9t2.md; blastChoreKnobs.deadEnd): and at 9t's dead end, no cell aside from it (choreAtDeadEnd).
   */
  private choreUnderGhast(blast: ReturnType<typeof blastThreat>): string | null {
    const { bot } = this.host;
    if (!blastChoreKnobs.giveWay || !bot.entity || sealedIn(bot)) return null;
    if (blast) return `firm_ground: ${blast.why}`;
    const shot = !this.host.activity.fighting ? ghastShotToStepFrom(bot) : null;
    if (!shot) return null;
    if (shotPushesOffEdge(bot, shot, OPEN_HIT_KEEP)) return `${shot.why}; a chore under way where its hit's push carries the bot over a deadly edge within ${OPEN_HIT_KEEP}`;
    const stand = choreUnderStand(bot);
    if (stand) return `${shot.why}; ${stand}`;
    const deadEnd = choreAtDeadEnd(bot, shot);
    return deadEnd ? `${shot.why}; ${deadEnd}` : null;
  }

  /**
   * 20c4 (shotSight.ts shotSightKnobs.turnBeside, docs/phases/20c4.md section 6; ghastPier13z's pier, z13j-s1's place: thrown off
   * the pier 3 of 3 on the first cut against 0 of 3 on the line): a ghast's shot heard out of the view and its fireball not seen
   * (the quiet chore's hand held or its window open: early_gear's crafts; or its own looks took the head off the shot turned to),
   * the bot where the line's give-way reads a fireball seen (choreUnderGhast): the floor under the feet a burst takes, or a hit's
   * push from the shot's side over a deadly edge within OPEN_HIT_KEEP. The chore gives way; the turn and the sight's reads next
   * (a player shuts his crafting at a ghast's shot). `t`: the shot's, turned to again once the chore has let the head go. Null: on.
   */
  private choreUnderHeardGhast(): { why: string; t: number } | null {
    const { bot } = this.host;
    if (!shotSightKnobs.turnBeside || !blastChoreKnobs.giveWay || !bot.entity?.position || sealedIn(bot)) return null;
    const heard = bigShotHeard(bot);
    if (!heard || heard.family !== "ghast") return null;
    const e = bot.entity;
    const said = `a ghast's shot heard ${Math.round(heard.distance)} blocks away (its fireball out of the view)`;
    const floor = e.onGround ? floorGivesWay((p) => bot.blockAt(p), resistanceOf(bot), e.position, bot.health) : null;
    if (floor) return { why: `${said}; the floor under the feet ${describeFloor(floor)}`, t: heard.t };
    const dir = e.position.offset(0, 0.9, 0).minus(heard.point);
    const n = Math.hypot(dir.x, dir.y, dir.z) || 1;
    if (shotPushesOffEdge(bot, { dir: dir.scaled(1 / n) }, OPEN_HIT_KEEP)) return { why: `${said}; a chore under way where its hit's push carries the bot over a deadly edge within ${OPEN_HIT_KEEP}`, t: heard.t };
    // 10h2 (docs/phases/10h2.md; blastChoreKnobs.stand): or where its burst takes the stand (choreUnderStand).
    const stand = choreUnderStand(bot);
    if (stand) return { why: `${said}; ${stand}`, t: heard.t };
    // 9t2 (docs/phases/9t2.md; blastChoreKnobs.deadEnd): or at 9t's dead end, no cell aside from the shot's line (choreAtDeadEnd).
    const deadEnd = choreAtDeadEnd(bot, { from: heard.point, dir: dir.scaled(1 / n) });
    return deadEnd ? { why: `${said}; ${deadEnd}`, t: heard.t } : null;
  }

  /** 18k (wallGap.ts sealedForTick): a hostile the bot knows of in the sword's reach and in sight from its eyes, as the meal's cut reads it (mealCut). */
  private hostileInReach(): boolean {
    const { bot } = this.host;
    const letBe = this.mealLetsBe();
    return knownHostiles(bot, DEFEND_RANGE).some((e) => !NO_MELEE.has(e.name) && !LEFT_TO_THE_PROGRAM.has(e.name) && !!bot.entities[e.id] && !letBe(e.id) && entityInReach(bot, bot.entities[e.id]).ok);
  }

  /** 6a: why a meal begun at `since` is to stop now: a mob hit the bot since, or a hostile is at hand (8w: or it stands in fire; 11n: or a ghast's shot at a deadly edge). Null: eat on. */
  private mealCut(since: number): string | null {
    const { bot } = this.host;
    // 16n (z16e-s6: six meals in the powder snow while it froze): a block hurting the body, out of it first (off_hurting_block next).
    if (this.hurtingNow) return this.hurtingNow.why;
    // 8w (z5b-s2 at 172.76: a meal held the bot 1 s in soul fire, three hits, no reflex): standing in fire, out of it first
    // (out_of_fire next). A fire in the blaze cage is the cage's (as the tick's own fire).
    const caged = cagePhase(bot);
    if (inFire(bot) && !(caged && insideCage(bot, caged))) return "standing in fire";
    // 17i2 (letBeKnobs.meal): a small cube let be, its blow or its reach, cuts no meal.
    const letBe = this.mealLetsBe();
    const hit = recentHits(bot, Date.now() - since + 1).filter((h) => h.t >= since && isMob(bot, h.id) && !letBe(h.id)).pop();
    if (hit) return `hit by ${hit.name}`;
    // 7n: firm_ground first (blastFloor.ts).
    const blast = blastThreat(bot);
    if (blast && !sealedIn(bot)) return blast.why;
    // 11n (z10z-s1): a ghast's shot whose open hit's push (no shield beside the meal) carries the bot over a deadly edge,
    // where the shot rule answers it (between programs, or beside a program that does not walk): the step aside first
    // (ghastDodge.ts shotCutsMeal, OPEN_HIT_KEEP).
    const edgeShot = !sealedIn(bot) && (!this.host.busy || !walkingNow(bot)) && !this.host.activity.fighting ? shotCutsMeal(bot) : null;
    if (edgeShot) return edgeShot;
    const near = this.mealReachCut(letBe);
    return near ? `${near}, in reach` : null;
  }

  /**
   * The meal's cut by a hostile at hand (mealCut's last reading; meal1's hold of a meal's start reads the same): the one the bot
   * knows of (12m, mobKnown.ts) in the sword's reach, not one the meal lets be, as words, or null.
   */
  private mealReachCut(letBe: (id: number) => boolean = this.mealLetsBe()): string | null {
    const { bot } = this.host;
    const near = knownHostiles(bot, DEFEND_RANGE).find((e) => !NO_MELEE.has(e.name) && !LEFT_TO_THE_PROGRAM.has(e.name) && bot.entities[e.id] && !letBe(e.id) && entityInReach(bot, bot.entities[e.id]).ok);
    return near ? `${near.name} ${near.distance} blocks away` : null;
  }

  /**
   * 17i2, the owner's word (smallCubes.ts letBeKnobs.meal: "small cubes should not interrupt eating"): which mobs a meal lets
   * be, by id (cubeCutsNoMeal): a small magma cube 12o lets be while no swarm is about the bot (the small cubes about it among
   * the known hostiles, as the tick counts 17i's swarm), and one gone that the swat struck. None with the knob off (the line's).
   */
  private mealLetsBe(): (id: number) => boolean {
    const { bot } = this.host;
    if (!letBeKnobs.meal || !bot.entity) return () => false;
    const wanted = stepWantsCubes(bot);
    const feet = bot.entity.position;
    const swarm = wanted ? 0 : knownHostiles(bot, FLEE_DISTANCE).filter((e) => smallCubeAbout(feet, bot.entities[e.id])).length;
    return (id) => {
      const e = bot.entities[id];
      const atRim = !!e?.position && smallMagmaCube(e) && smallCubeAtRim((p) => bot.blockAt(p), feet, e.position, bot.health);
      return cubeCutsNoMeal(e, { wanted, swarm, atRim, swatted: this.swatted.has(id) });
    };
  }
  /**
   * 10g: the pearls and rods a fight left at hand, picked up within its reaction (killLoot.ts's rule); the drop of a kill
   * of an enderman or a blaze that has not shown yet waited for a moment. Its words, or null when there was nothing to
   * take or it was not safe.
   */
  private async lootAfterFight(signal: AbortSignal, killed: boolean): Promise<string | null> {
    const { bot } = this.host;
    if (killed && killLootNear(bot).length === 0) {
      const until = Date.now() + KILL_DROP_SHOWS_MS;
      while (Date.now() < until && !signal.aborted && killLootNear(bot).length === 0) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (signal.aborted || killLootNear(bot).length === 0) return null;
    const unsafe = killLootUnsafeNow(bot);
    if (unsafe) return `the drop at hand left for now (${unsafe})`;
    try {
      return await pickUpKillLoot(this.host.context(signal));
    } catch (error) {
      return `the drop at hand: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  /** No flight from a group before this: the last one found no way out (5r). */
  private fleeQuietUntil = 0;
  /** old3 (crowdCut.ts): when 5r's group cut last cut a reaction for a crowd at hand (its read carried into the next tick), or null. */
  private crowdCutAt: number | null = null;
  /** old3: that cut's group read. */
  private crowdCutRead: DangerRead | null = null;
  /** 10v: the step off a stand a skeleton's push carries over a deadly edge (shooterAtEdge) not again before this. */
  private edgeBackQuietUntil = 0;
  /** 11d: the distances of the mobs that strike at the looks, for one coming at the bot at a rim (rimCharge.ts). */
  private readonly closing = new ClosingWatch();
  /** 11d: a mob whose charge at a rim found no stand nor a way back, not answered so again before its time here. */
  private readonly rimQuiet = new Map<number, number>();

  /**
   * 10v: a skeleton in sight whose arrow's push (its way from the skeleton through the feet) carries the bot over a deadly
   * edge within PUSH_KEEP (fightEdge.ts pushCarriesOver), with a point of the trail back where that push is clear and no
   * deadly drop or lava is beside (pushClearPointBack): its id and the reason; null otherwise.
   */
  /** 12m: witch.ts witchThrowing, of the witches the bot knows of (mobKnown.ts): one in sight within its sight, nearest first. */
  private witchThrowingKnown(): (EntityInfo & { seen: boolean }) | null {
    const { bot } = this.host;
    if (!witchKnobs.on) return null;
    return witchesAbout(bot, WITCH_SIGHT).find((w) => w.seen && mobKnown(bot, bot.entities[w.id])) ?? null;
  }

  /**
   * 12m (mobKnown.ts): the safety read of the quiet chores' cut (gearDanger.ts choreCut), with the hostiles the bot does not
   * know of left out: a mob behind the rock cuts no chore.
   */
  private knownSafety(): ReturnType<typeof safetyOf> {
    const { bot } = this.host;
    return safetyOf(bot, unknownHostileIds(bot, SAFE_SIGHT));
  }

  /** 8c's chore cut (gearDanger.ts choreCut); 21b: heal_up gives way to a mob's hit, not to the Wither's or the poison's ticks alone (healFirst.ts healHurtMs). */
  private choreCutOf(name: string): string | null {
    const { bot } = this.host;
    const safety = this.knownSafety();
    if (name !== "heal_up") return choreCut(safety);
    const mobHit = recentHits(bot, CHORE_HURT_MS).some((hit) => isMob(bot, hit.id));
    return choreCut({ ...safety, msSinceHurt: healHurtMs(safety.msSinceHurt, mobHit) });
  }

  /**
   * 12m: whether the head is free for a look toward a sound: no reaction, fall or fight; no program, or one in mc.wait; no
   * walk, nothing in the hand or in use, no dig, no window, not in bed nor mounted.
   */
  private headFree(): boolean {
    const { bot } = this.host;
    if (this.acting || this.current || this.takeover || this.fall.active || this.host.activity.fighting) return false;
    if (this.host.busy && declaredWait(bot) !== "mc.wait") return false;
    if (!bot.entity || bot.usingHeldItem || bot.targetDigBlock || bot.currentWindow || bot.isSleeping || (bot as unknown as { vehicle?: unknown }).vehicle) return false;
    if (bot.controlState ? walkingNow(bot) : bot.pathfinder?.isMoving()) return false;
    return !(this.handLock ??= this.host.context(new AbortController().signal).hand).locked;
  }

  /** 12m: the turn toward a sound ended (its aim's signal), if one is under way. */
  private endSoundTurn(): void {
    const turn = this.soundTurn;
    if (!turn) return;
    this.soundTurn = null;
    turn.controller.abort("the head taken");
  }

  /** 12m: a turn toward a sound under way (true), or one begun now (true); false when there is none to make. */
  private soundTurnNow(): boolean {
    if (this.soundTurn) return true;
    const { bot } = this.host;
    const heard = soundToTurnTo(bot, this.soundTurnedTo);
    if (!heard || !this.headFree()) return false;
    this.soundTurnedTo = heard.t;
    const controller = new AbortController();
    const turn = { controller, id: heard.id, name: heard.name, at: Date.now() };
    this.soundTurn = turn;
    const where = `${heard.name} heard ${Math.round(heard.distance)} blocks away (${heard.sound})`;
    tellSoundTurn(bot, `turning toward ${where}`);
    void turnToward(bot, heard.point, controller.signal)
      .catch(() => 0)
      .then(() => {
        if (this.soundTurn === turn) this.soundTurn = null;
        if (controller.signal.aborted) {
          tellSoundTurn(bot, `the turn toward ${where} cut: the head taken`);
          return;
        }
        const entity = bot.entities[heard.id];
        tellSoundTurn(bot, `turned toward ${where} in ${Date.now() - turn.at} ms: ${entity && mobKnown(bot, entity) ? "it is known now" : "nothing seen there"}`);
      });
    return true;
  }

  private shooterAtEdge(): { id: number; why: string } | null {
    const { bot } = this.host;
    const lookup = (p: Vec3) => bot.blockAt(p);
    const feet = bot.entity.position;
    const deadly = (p: Vec3Like): boolean => {
      const c = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
      return deepestDropBeside(lookup, c) >= unsafeDrop(bot.health) || lavaBeside(lookup, c);
    };
    // 12m: a skeleton the bot knows of (mobKnown.ts).
    for (const e of skeletonsAbout(bot, (s) => entityInSight(bot, s) && mobKnown(bot, s))) {
      if (!pushCarriesOver(lookup, feet, { x: feet.x - e.position.x, z: feet.z - e.position.z }, bot.health)) continue;
      if (!pushClearPointBack(lookup, this.trail, feet, e.position, bot.health, deadly)) return null;
      const off = Math.round(e.position.distanceTo(feet) * 10) / 10;
      return { id: e.id, why: `${e.name} ${off} blocks away in sight, no shield, the bot on a stand its arrow's push carries over a deadly edge: off it back the way it came` };
    }
    return null;
  }
  /** 8i: no shaft from a witch before this: the last found no ground for one. */
  private witchBelowAgainAt = 0;
  /** 9e: the flights from each witch (its id), their times, within WITCH_FLIGHTS_MS. */
  private readonly witchFlights = new Map<number, number[]>();

  /** 9e: a flight from this witch noted (witch.ts WITCH_FLIGHTS_TO_FIGHT). */
  private noteWitchFlight(id: number): void {
    const now = Date.now();
    for (const [k, times] of this.witchFlights) if (times.every((t) => now - t > WITCH_FLIGHTS_MS)) this.witchFlights.delete(k);
    this.witchFlights.set(id, [...(this.witchFlights.get(id) ?? []).filter((t) => now - t <= WITCH_FLIGHTS_MS), now]);
  }

  /** 9e: the flights from this witch within WITCH_FLIGHTS_MS. */
  private witchFlightsFrom(id: number): number {
    const now = Date.now();
    return (this.witchFlights.get(id) ?? []).filter((t) => now - t <= WITCH_FLIGHTS_MS).length;
  }

  /** No clean_up again before this (it took what it could; the rest waits). */
  private tidyQuietUntil = 0;
  /** 5s: no spoil thrown out again before this. */
  private junkQuietUntil = 0;
  private roomQuietUntil = 0;
  /** No gather again before this. */
  private gatherQuietUntil = 0;
  private boatBackQuietUntil = 0;

  /** Interrupts the running program, runs the reaction with a time limit, and records what happened. */
  /** The last hold in walls that did not heal the bot (5l): not held again for 30 s. */
  private lastHold: { at: number; health: number } | null = null;

  /** Reactions that ended on a target still alive (handBack.ts): one handed back and forth is held back. */
  private readonly handBacks = new HandBacks();
  /** 8v3: when the trace last noted the cycle held back at a skeleton, by its id (noteCycleHeld). */
  private readonly cycleHeldNoted = new Map<number, number>();
  /** 8v4: when the trace last noted the defend held back at a skeleton beside a blaze, by its id (noteDefendHeld). */
  private readonly defendHeldNoted = new Map<number, number>();
  /** 8v4 (besideBlazeKnobs.seenMs): when the cycle's reading of the others (othersNear: its start's and its stop's) last counted a blaze, by its id. */
  private readonly blazeCountedAt = new Map<number, number>();

  /** 8g: the hostiles at hand (within spawners.ts's AT_HAND), for putting a spawner out (putOutWanted). */
  private atHandCount(hostiles?: EntityInfo[]): number {
    const { bot } = this.host;
    return (hostiles ?? nearbyEntities(bot, { kind: "hostile", maxDistance: SPAWNER_AT_HAND })).filter((e) => e.distance <= SPAWNER_AT_HAND && !LEFT_TO_THE_PROGRAM.has(e.name)).length;
  }

  /**
   * The dangerous group about the bot now (5r, readDanger), from the tick's hostiles and its "hittable", or read afresh.
   * 10m2: `shooterKnown`, a shooter known by sight or by its arrow counts as seeing the bot (the read at a cut).
   * 10m3: `crowdWide`, the crowd at hand counted the knockback's block wider (the read at a cut: hurtStanding.ts cutCrowdAt).
   */
  private dangerNow(hostiles?: EntityInfo[], hittable?: (e: EntityInfo) => boolean, shooterKnown = false, crowdWide = false): DangerRead {
    const { bot } = this.host;
    // 12m: read afresh, the mobs the bot knows of (mobKnown.ts), as the tick's own list.
    const list = hostiles ?? knownHostiles(bot, FLEE_DISTANCE);
    const canHurt = hittable ?? ((e: EntityInfo): boolean => {
      const entity = bot.entities[e.id];
      return !!entity && (entityInReach(bot, entity).ok || entityInSight(bot, entity));
    });
    const wither = bot.registry.effectsByName?.Wither?.id;
    const effects = bot.entity.effects as unknown as Record<number, unknown> | undefined;
    // 10m: a wave of zombies out of full gear below ground (zombieWave.ts), when one is about.
    const wave = list.length > 0 ? this.waveNow() : 0;
    // 14u (witherThree.ts `standEdge`): the stand against three not beside a drop or lava (deadEnd.ts badEndCell).
    const feetNow = bot.entity.position.floored();
    const threeNear = witherThreeKnobs.stand && list.filter((e) => WITHER_PAIR_KINDS.has(e.name)).length > 2;
    const threeEdge = threeNear && witherThreeKnobs.standEdge ? badEndCell(cellLookupOf(bot), { x: feetNow.x, y: feetNow.y, z: feetNow.z }) : null;
    // 14u: the stand's kit as 13u's lone stand reads it (witherPair.ts wornStand: a golden helmet worn under 15 % still counts while
    // it has WORN_STAND_USES; each blow takes a use of each piece, so without it the stand turned into the flight mid-fight on
    // 13u's bridge with the run's helmet at 15 of 77, the three at hand).
    const threeKit = threeNear && witherPairKnobs.wornStand ? fullKit(standGearOf(bot, WORN_STAND_USES)) : undefined;
    // 14u: the pair the stand leaves once the first is killed read so too (10p's pair kit from the stand's read): on 13u's bridge
    // the helmet worn under 15 % by the stand's blows turned the pair after it into the flight, the two at hand.
    const pairGear = witherThreeKnobs.stand && witherPairKnobs.wornStand ? standGearOf(bot, WORN_STAND_USES) : careGearOf(bot);
    const kitNow = fullKit(careGearOf(bot));
    // 16t (loneStriker.ts farFromKitLone, z16d-s5): the full kit above the defend's low-health cut (fleeAt), for the lone wither
    // skeleton's read beside blazes.
    const kitLone = loneKitKnobs.on && kitNow && bot.health > fleeAt(bot, list);
    // 20c (loneStriker.ts skeletonBesideLone, z20f-s7): the lone stand's kit (12x, 13u's worn reading) with a shield, at any health.
    const skeletonLone = loneSkeletonKnobs.on && carriesShield(bot) && fullKit(witherPairKnobs.wornStand ? standGearOf(bot, WORN_STAND_USES) : careGearOf(bot));
    const read = (crowdOff: boolean): DangerRead => readDanger(
      list.filter((e) => !LEFT_TO_THE_PROGRAM.has(e.name) && !tinyCube(bot.entities[e.id])),
      (e) => shieldKind((bot.entities[e.id] ?? e) as never),
      canHurt,
      (e) => {
        const inSight = inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position);
        if (inSight || !shooterKnown) return inSight;
        // 10m2 (hurtStanding.ts cutShooterKnobs.known): at the cut, a shooter the reflexes know by sight or by its arrow.
        return shooterCountsAtCut(false, howKnown(bot, bot.entities[e.id]), true);
      },
      { health: bot.health, burning: onFire(bot.entity), withering: wither !== undefined && !!effects?.[wither], poisoned: poisonToCome(bot), nether: normalizeDimension(bot.game?.dimension) === "the_nether", plain: plainCare(cautionOf(bot)), bare: cautionOf(bot).bareShooters, crowdOff, armoured: cautionOf(bot).armour !== "none", fullKit: kitNow, creeperStand: kitMeetsCreepers(kitNow), pairKit: witherPairKit(pairGear), shield: carriesShield(bot), endermanFight: this.enderFightNow(sealedIn(bot)), ...(kitLone ? { kitLone } : {}), ...(skeletonLone ? { skeletonLone } : {}), ...(wave > 0 ? { wave } : {}), ...(threeEdge ? { threeEdge } : {}), ...(threeKit !== undefined ? { threeKit } : {}), ...(crowdWide ? { crowdAt: cutCrowdAt(CROWD_AT_HAND, true) } : {}) },
      (e) => cubeSize(bot.entities[e.id] ?? (e as never))
    );
    const first = read(false);
    return first.crowd !== undefined && this.crowdOff(list) ? read(true) : first;
  }

  /**
   * 7z: where a crowd at hand (plainCrowd.ts) is no flight, those places' own rules as before: 6a's one-wide passage whose
   * only way out leads through them (corneredBy: only the front one reaches; at low health its walls); 7h's closed place
   * they follow a flight through (closedPlaceOf: at low health the flight, then the pillar).
   */
  private crowdOff(list: EntityInfo[]): boolean {
    const { bot } = this.host;
    return corneredBy(bot, list) !== null || closedPlaceOf(bot, list) !== null;
  }

  /**
   * 10e, the owner's word (2026-11-25, z9x-s6): a break-off's walls among many blazes (the crowd break-off's and the low-health
   * one's, wallFire.ts): not cut by a fire at the feet, no sword at a blaze and no wait for a shot between the blocks, the fire
   * punched out once they stand. The flag is set from the reaction's start (the wait for the program to let go is in it) and
   * let go at its end.
   */
  private wallsThroughFireOff(why: string, target: number): Promise<void> {
    this.wallsThroughFire = true;
    return this.takeOver("break_off", `${why}: the walls first, through the fire`, 45000, (ctx) => bunker(ctx, { throughFire: true }), target).finally(() => {
      this.wallsThroughFire = false;
    });
  }

  /**
   * 6x: the break-off from shooters that walk (walkingCrowd): the group's flight, which walls in only where the
   * terrain leaves no way out (fleeGroup); not again within 10 s of one that found none (the walls then, as before).
   * 20a3 (caveFlight.ts shooterDig, the owner's word): hit on the way below ground, a mob that strikes at hand, into the wall (20a's
   * dig-in on the way, as the group read's flight has it); no nook there and a shooter in sight, no walls where it stands: on.
   * 20a4 (caveFlight.ts shooterEnd, the owner's word): at a dead end with the shooters between the bot and the way out, into the wall
   * at its far end (19c's nook, else its walls where they close), not back past them.
   */
  private runFromShooters(why: string, target: number): Promise<void> {
    return this.takeOver("flee_group", `${why}: away from them first, walls only with no way out`, 90000, async (ctx) => {
      this.shooterFlight = true;
      try {
        // 8v: from skeletons only, the zigzag (shooterFight.ts); from other shooters as before.
        // 20a3 (caveFlight.ts shooterDig, the owner's word): hit on the way, into the wall (20a's dig-in of the group read's flight);
        // while it digs in and walls up, not cut by 8v's low cut of this flight (its walls are the walls); nothing of either, on.
        const digIn = async (c: ActionContext, hits: number): Promise<string> => {
          this.shooterFlight = false;
          const dug = await this.digIntoWall(c, hits, `hit ${hits} times on the flight from shooters, a mob that strikes at hand, below ground`, caveFlightKnobs.shooterDigSight, caveFlightKnobs.shooterDigMoves);
          if (!dug) this.shooterFlight = true;
          return dug;
        };
        // 20a3 (caveFlight.ts shooterDigMoves, the review): the flight on after that no got nowhere, a striker at hand: into the wall
        // once more without the sight rule (19c's nook, else its walls where it stands where they close, in a shooter's sight too).
        const digInStill = async (c: ActionContext, hits: number): Promise<string> => {
          this.shooterFlight = false;
          const dug = await this.digIntoWall(c, hits, `hit ${hits} times on the flight from shooters, a mob that strikes at hand, below ground, the flight on got nowhere`, false, true, caveFlightKnobs.stillWalls);
          if (!dug) this.shooterFlight = true;
          return dug;
        };
        // 20a4 (caveFlight.ts shooterEnd, the owner's word on 20a3's question 1): at a dead end with the shooters between the bot and
        // the way out, not back past them: at its far end into the wall, 19c's nook first (a failed step into it once more), else its
        // walls where they close, a shooter in sight or not (20a2's walls at a dead end's far end; the review's second dig-in).
        const digInAtEnd = async (c: ActionContext, hits: number): Promise<string> => {
          this.shooterFlight = false;
          const dug = await this.digIntoWall(c, hits, "a dead end, the shooters between the bot and the way out, below ground: at its far end, not back past them", false, true);
          if (!dug) this.shooterFlight = true;
          return dug;
        };
        const moves = caveFlightKnobs.shooterDig && caveFlightKnobs.shooterDigSight && caveFlightKnobs.shooterDigMoves;
        const text = await fleeGroup(ctx, { zigzag: skeletonsAbout(this.host.bot, (e) => entityInSight(this.host.bot, e)).length > 0, weave: shooterKnobs.zigzag, ...(caveFlightKnobs.shooterDig ? { digIn } : {}), ...(moves ? { digInStill } : {}), ...(caveFlightKnobs.shooterEnd ? { digInAtEnd } : {}) });
        if (text.startsWith("no way out")) this.fleeQuietUntil = Date.now() + 10000;
        return text;
      } finally {
        this.shooterFlight = false;
      }
    }, target);
  }

  /**
   * 8v: the answer to the skeletons about now (shooterFight.ts shooterAnswer) and the nearest of them, or null: those of the
   * skeleton kind in sight within 16; another hostile within 10 that can reach the bot (not a creeper: its reflex is first)
   * leaves the line's rules.
   */
  private shooterAnswerNow(hostiles: EntityInfo[], hittable?: (e: EntityInfo) => boolean, engaged?: boolean, own = false): (NonNullable<ShooterAnswer> & { id: number }) | null {
    const { bot } = this.host;
    if (!shooterKnobs.fight) return null;
    // 12m (mobKnown.ts): as a trigger, only the skeletons and the witch the bot knows of; `own`, a reaction under way reading
    // the mobs it answers (the fight's stop, the flight's walls): as before.
    const known = (e: Entity): boolean => own || mobKnown(bot, e);
    // 9e, at the merge of 8v (the coordinator's order: the witch's rule first while one is in sight): a witch that throws
    // at the bot (in sight within 16) leaves the skeletons' rules, here and in the fight's own stop (z7e-s2: two skeletons at
    // hand, the witch 15.7 off and walking in; a stand at the skeletons is a stand in its throw). The witch's branch next.
    if (witchWaysKnobs.round && (own ? witchThrowing(bot) : this.witchThrowingKnown())) return null;
    // 17a (pillagers.ts cycleKinds, the owner's word): with armour and a shield, pillagers as the skeleton kinds.
    const kinds = this.cycleKindsNow();
    const skeletons = skeletonsAbout(bot, (e) => entityInSight(bot, e) && known(e), kinds);
    if (skeletons.length === 0) return null;
    const others = this.othersNear(hostiles, kinds, hittable).length;
    const health = bot.health - poisonToCome(bot);
    // 17c (parched.ts weakWallsAt, parchedKnobs.weakWalls; z17d-s5): weakened by a parched's arrows so that the sword's hit is 2 or
    // less, at night at the surface, alone with them: the walls (8v's answer at its critical health) from the flight's health on,
    // only where they close all round (the drill at the run's shore: three sides up, the water's side open, the parched walked round
    // to it and shot on); elsewhere the low-health branch's ways as before.
    const weapon = chooseWeapon(bot);
    const weakness = weaknessOf(bot);
    const weakWalls = shooterKnobs.fight && others === 0 ? weakWallsAt({ night: cautionOf(bot).night, weapon, level: weakness, wallsAt: shooterKnobs.wallsAt, fleeAt: fleeAt(bot, hostiles) }) : null;
    if (weakWalls !== null && health > shooterKnobs.wallsAt && health <= weakWalls && !sealedAround(bot) && carriedWallBlocks(bot) >= BUNKER_BLOCKS && wallsCanGoUp(bot, "melee")) {
      const n = `${skeletons.length} skeleton${skeletons.length === 1 ? "" : "s"} in sight`;
      return { answer: "walls", why: `health ${Math.round(health * 10) / 10}/20 with ${n}, weakened by their arrows at night (the ${weapon ?? "hand"}'s hit ${hitUnderWeakness(weapon, weakness)}): walled in at once with blocks, not a run under their arrows`, id: skeletons[0].id };
    }
    const answer = shooterAnswer({
      shooters: skeletons.length,
      pillagers: skeletons.filter((e) => e.name === "pillager").length,
      // bows3 (piglinBolts.ts): the crossbow piglins in the cycle, for the words.
      piglins: skeletons.filter((e) => e.name === "piglin").length,
      others,
      health,
      armour: cautionOf(bot).armour,
      // 17c2 (parched.ts weakFlees, parchedKnobs.weakFlee): weakened so, no cycle (its flight at the run's health and the walls as before).
      armed: weapon !== null && !weakFlees(weapon, weakness),
      shield: carriesShield(bot),
      // The walls' plan read only at the walls' health (it is the dearest read here).
      walls: health <= shooterKnobs.wallsAt && !sealedAround(bot) && carriedWallBlocks(bot) >= BUNKER_BLOCKS && wallsCanGoUp(bot, "shots"),
      engaged: engaged ?? this.skeletonOnTheBot(skeletons, own ? undefined : known)
    });
    return answer ? { ...answer, id: skeletons[0].id } : null;
  }

  /**
   * 8v: the other hostiles of `hostiles` within OTHERS_NEAR that can reach the bot (not of the cycle's `kinds`, not a creeper: its
   * reflex is first), by `canHurt`; by default as the cycle's stop reads them (in the sword's reach or in sight). 8v3: the
   * tick's start of the cycle reads them so too (stopHostiles, no `canHurt`).
   */
  private othersNear(hostiles: EntityInfo[], kinds: ReadonlySet<string>, canHurt?: (e: EntityInfo) => boolean): EntityInfo[] {
    const { bot } = this.host;
    const hurts = canHurt ?? ((e: EntityInfo): boolean => {
      const entity = bot.entities[e.id];
      return !!entity && (entityInReach(bot, entity).ok || entityInSight(bot, entity));
    });
    // bows3 (piglinBolts.ts cycleTakes): a piglin with a sword (or a neutral one) is one of the others with crossbow piglins in the cycle.
    const others = hostiles.filter((e) => !cycleTakes(bot, kinds, bot.entities[e.id]) && e.name !== "creeper" && !LEFT_TO_THE_PROGRAM.has(e.name) && e.distance <= OTHERS_NEAR && hurts(e));
    // 8v4 (besideBlazeKnobs.seenMs): the blazes this reading counted, for the cycle's next start (blazesBeside).
    const now = Date.now();
    for (const e of others) if (e.name === "blaze") this.blazeCountedAt.set(e.id, now);
    if (this.blazeCountedAt.size > 32) for (const [k, t] of this.blazeCountedAt) if (t <= now - besideBlazeKnobs.seenMs) this.blazeCountedAt.delete(k);
    return others;
  }

  /** pig1 (piglinPair.ts piglinToStand): the piglin with a sword to stand against at low health, or null. */
  private piglinStandNow(canHurt: (e: EntityInfo) => boolean): { id: number; why: string } | null {
    const { bot } = this.host;
    if (!piglinKnobs.standLow) return null;
    const near = knownHostiles(bot, 16).filter(canHurt).flatMap((e) => {
      const entity = bot.entities[e.id];
      return entity ? [{ id: e.id, name: e.name, distance: e.distance, kind: String(shieldKind(entity as never)) }] : [];
    });
    const at = piglinToStand({ kit: fullKit(careGearOf(bot)), near });
    return at ? { id: at.id, why: `a piglin with a sword ${at.distance} blocks away, the piglin group fought: stood against with the shield (no walls, no flight: it keeps pace)` } : null;
  }

  /** pig1 (piglinPair.ts guardGivesWayTo): a piglin with a sword at hand, in sight, as words ("piglin 1.2 blocks away"), or null. */
  private swordPiglinAtHand(): string | null {
    const { bot } = this.host;
    const near = knownHostiles(bot, DEFEND_RANGE).flatMap((e) => {
      const entity = bot.entities[e.id];
      return entity ? [{ name: e.name, distance: e.distance, kind: shieldKind(entity as never), seen: entityInSight(bot, entity) }] : [];
    });
    const at = guardGivesWayTo(near, DEFEND_RANGE);
    return at ? `${at.name} ${at.distance} blocks away with a sword` : null;
  }

  /** 8v: the hostiles the cycle's stop reads (every one within FLEE_DISTANCE, known or not); 8v3: its start's look at the others too. */
  private stopHostiles(): EntityInfo[] {
    return nearbyEntities(this.host.bot, { kind: "hostile", maxDistance: FLEE_DISTANCE });
  }

  /**
   * 8v4: the blazes within OTHERS_NEAR (every one, known or not), each as the reflexes read it now (shooterFight.ts BlazeBeside):
   * known to them (mobKnown.ts), or counted by the cycle's reading of the others within besideBlazeKnobs.seenMs.
   */
  private blazesBeside(): BlazeBeside[] {
    const { bot } = this.host;
    const now = Date.now();
    return nearbyEntities(bot, { kind: "hostile", maxDistance: OTHERS_NEAR, name: "blaze" }).flatMap((e) => {
      const entity = bot.entities[e.id];
      if (!entity || isDead(bot, entity)) return [];
      const known = mobKnown(bot, entity) || blazeCountedLately(this.blazeCountedAt.get(e.id), now);
      return [{ name: e.name, distance: e.distance, inSight: entityInReach(bot, entity).ok || entityInSight(bot, entity), known }];
    });
  }

  /** 8v4 (Q187): the defend at `target` held for a blaze in sight (shooterFight.ts defendHeldByBlaze): its words, or null. 8v6: answer_hit's too. */
  private defendBesideBlaze(target: { id: number; name: string }): string | null {
    const { bot } = this.host;
    const entity = bot.entities[target.id];
    if (!entity || !SKELETON_KINDS.has(target.name)) return null;
    return defendHeldByBlaze({ target: target.name, inReach: entityInReach(bot, entity).ok, shield: carriesShield(bot), blazes: this.blazesBeside() });
  }

  /**
   * 8v6 (heldCoverKnobs): the eyes of the blazes within OTHERS_NEAR known to the reflexes now (blazesBeside's reading: mobKnown.ts, or
   * counted by the cycle's reading within besideBlazeKnobs.seenMs), each read again where it is when asked (take_cover's `alsoFrom`).
   */
  private blazeEyesBeside(): () => Vec3[] {
    const { bot } = this.host;
    const now = Date.now();
    const ids = nearbyEntities(bot, { kind: "hostile", maxDistance: OTHERS_NEAR, name: "blaze" })
      .filter((e) => {
        const entity = bot.entities[e.id];
        return !!entity && !isDead(bot, entity) && (mobKnown(bot, entity) || blazeCountedLately(this.blazeCountedAt.get(e.id), now));
      })
      .map((e) => e.id);
    return () =>
      ids.flatMap((id) => {
        const b = bot.entities[id];
        return b?.position && !isDead(bot, b) ? [b.position.offset(0, (b.height ?? 1.8) * 0.85, 0)] : [];
      });
  }

  /** 8v4: the trace's line for a defend held back for a blaze in sight (the "defend_held" event), for one skeleton at most each CYCLE_HELD_NOTE_MS. */
  private noteDefendHeld(id: number, words: string): void {
    const now = Date.now();
    if ((this.defendHeldNoted.get(id) ?? 0) > now - CYCLE_HELD_NOTE_MS) return;
    this.defendHeldNoted.set(id, now);
    if (this.defendHeldNoted.size > 32) for (const [k, t] of this.defendHeldNoted) if (t <= now - CYCLE_HELD_NOTE_MS) this.defendHeldNoted.delete(k);
    (this.host.bot as unknown as { emit(event: string, data: unknown): void }).emit("defend_held", words);
  }

  /** 8v3: the trace's line for a cycle held back (the "cycle_held" event), for one skeleton at most each CYCLE_HELD_NOTE_MS. */
  private noteCycleHeld(id: number, words: string): void {
    const now = Date.now();
    if ((this.cycleHeldNoted.get(id) ?? 0) > now - CYCLE_HELD_NOTE_MS) return;
    this.cycleHeldNoted.set(id, now);
    if (this.cycleHeldNoted.size > 32) for (const [k, t] of this.cycleHeldNoted) if (t <= now - CYCLE_HELD_NOTE_MS) this.cycleHeldNoted.delete(k);
    (this.host.bot as unknown as { emit(event: string, data: unknown): void }).emit("cycle_held", words);
  }

  /**
   * 17a (pillagers.ts cycleKinds): the kinds 8v's cycle takes now, by the armour worn and the shield carried. bows3
   * (piglinBolts.ts piglinBoltKnobs.cycle): the piglin too, each one taken with a crossbow and hostile only (cycleTakes).
   */
  private cycleKindsNow(): ReadonlySet<string> {
    const { bot } = this.host;
    const kit = { armour: cautionOf(bot).armour, shield: carriesShield(bot) };
    return cycleKindsWithPiglins(cycleKinds(kit), kit);
  }

  /**
   * 17a (pillagers.ts pairFlight, the owner's word): two or more pillagers known within PAIR_WITHIN that see the bot, no armour
   * and no shield, outside an outpost's zone: their ids, the nearest first, and the words; else null.
   */
  private pillagerPairNow(hostiles: EntityInfo[]): { ids: number[]; why: string } | null {
    const { bot } = this.host;
    if (!pillagerKnobs.pair || !bot.entity) return null;
    const seeing = hostiles.filter((e) => e.name === "pillager" && e.distance <= PAIR_WITHIN && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
    if (seeing.length < 2) return null;
    const p = bot.entity.position;
    const why = pairFlight({ pillagers: seeing.length, nearest: seeing[0].distance, armour: cautionOf(bot).armour, shield: carriesShield(bot), inOutpost: inOutpostZone(bot, { x: p.x, y: p.y, z: p.z }) });
    return why ? { ids: seeing.map((e) => e.id), why } : null;
  }

  /** 8v: one of the skeletons is on the bot: a bow drawn at it or an arrow coming, a hit by one within 3 s, or one within ENGAGED_NEAR. */
  private skeletonOnTheBot(skeletons: Entity[], known?: (e: Entity) => boolean): boolean {
    const { bot } = this.host;
    if (shotComing(bot, false, known)) return true;
    const hit = lastAttacker(bot);
    // bows3: a piglin's hit counts only from one the cycle takes (piglinBolts.ts cycleTakes: a crossbow, hostile).
    if (hit && Date.now() - hit.t < 3000 && this.cycleKindsNow().has(hit.name) && (hit.name !== "piglin" || cycleTakes(bot, this.cycleKindsNow(), bot.entities[hit.id]))) return true;
    return skeletons.some((e) => e.position.distanceTo(bot.entity.position) <= ENGAGED_NEAR);
  }

  /**
   * 7j/7r: the low dig-in's trigger now (respawnNight.ts judgeLowDigIn, digInKnobs): at night at the surface, low, a walking
   * shooter in sight, none too near for the digs; its reason, or null. The tick's own, and 8v's cut of a flight from shooters.
   */
  private lowDigInNow(care: Caution, sealed: boolean, hostiles: EntityInfo[]): string | null {
    const { bot } = this.host;
    if (!digInKnobs.lowNight || !care.night || sealed || sealedAround(bot) || hostiles.length === 0 || Date.now() < this.digInQuietUntil) return null;
    return judgeLowDigIn({ night: care.night, armour: care.armour, health: bot.health - poisonToCome(bot), sealed, hostiles: hostiles.map((e) => ({ name: e.name, distance: e.distance, inSight: inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position) })) });
  }

  /**
   * 17d (gatherFood.ts judgeLowNight, lowHuntKnobs.night): the walls for a night too hurt for it now: its reason, or null. The
   * cheap reads first; the walls' plan and the bed's look only for a bot too hurt for the night at night at the surface.
   */
  private lowNightNow(care: Caution, sealed: boolean, hostiles: EntityInfo[]): string | null {
    const { bot } = this.host;
    // peace1 (peace.ts): not on peaceful, where health comes back by itself and no mob comes.
    if (!lowHuntKnobs.night || !care.night || sealed || Date.now() < this.lowNightQuietUntil || peacefulNow(bot)) return null;
    const health = bot.health - poisonToCome(bot);
    const foodCarried = chooseFood(bot) !== null;
    if (!tooHurtBy({ overworld: true, health, food: bot.food, foodCarried }) || sealedAround(bot)) return null;
    const mobNear = hostiles.some((e) => e.distance < (SPIDERS.has(e.name) ? DIG_IN_LEAD : DIG_IN_LEAD_NARROW));
    // On the ground, out of the water (walls round a cell of water keep a bot in it: the land first, as the run's way off the shore).
    const landed = !!bot.entity.onGround && (bot.entity as unknown as { isInWater?: boolean }).isInWater !== true;
    const walls = !mobNear && landed && carriedWallBlocks(bot) >= BUNKER_BLOCKS && wallsCanGoUp(bot, "melee");
    const bed = walls && bedWanted(bot, { busy: this.host.busy, fighting: this.host.activity.fighting, hand: (this.handLock ??= this.host.context(new AbortController().signal).hand) }) !== null;
    return judgeLowNight({ night: care.night, health, food: bot.food, foodCarried, sealed: false, mobNear, walls, bed });
  }

  /**
   * 10u (endermanGroup.ts): the nook wanted now: the group's answer "nook" (12l: endermanGroupNow), its plan from where the bot
   * stands. None to be had there: not looked for again for 5 s (the group's rules have it meanwhile).
   */
  private nookNow(sealed: boolean): { why: string; plan: NookPlan; target: number } | null {
    const group = this.endermanGroupNow(sealed);
    return group && group.answer === "nook" && group.plan ? { why: group.why, plan: group.plan, target: group.target } : null;
  }

  /**
   * The group read's `endermanFight` (readDanger: no flight from an enderman group): the fight's answer; 15c, with
   * endermanGroupKnobs.otherwise other than "flee", the nook's too (never the group's flight from endermen: the nook's reaction
   * or, where it cannot start, the defend).
   */
  private enderFightNow(sealed: boolean): boolean {
    const answer = this.endermanGroupNow(sealed)?.answer;
    return answer === "fight" || (endermanGroupKnobs.otherwise !== "flee" && answer === "nook");
  }

  /**
   * 12l (endermanGroup.ts endermanGroupAnswer, the owner's word of 2026-11-27): the answer to two or more angry endermen known
   * within ENDERMAN_GROUP_NEAR in the overworld or the Nether, or null: the fight in full gear up to the count, else the nook
   * where one is to be had (on the ground, not in water nor a boat nor walled: 10u's gates) with the time to dig it and none
   * failed in this encounter, else the fight in full gear, the line's group rules without. Kept 50 ms.
   */
  private endermanGroupNow(sealed: boolean): { answer: EndermanGroupAnswer; why: string; plan: NookPlan | null; target: number } | null {
    const now = Date.now();
    const hit = this.enderAnswerCache;
    if (hit && hit.sealed === sealed && now - hit.at < 50) return hit.value;
    const value = this.endermanGroupRead(sealed, now);
    this.enderAnswerCache = { at: now, sealed, value };
    return value;
  }

  private endermanGroupRead(sealed: boolean, now: number): { answer: EndermanGroupAnswer; why: string; plan: NookPlan | null; target: number } | null {
    const { bot } = this.host;
    if (!bot.entity || !endermanGroupHere(bot)) return null;
    const angryAll = angryEndermenKnown(bot, ENDERMAN_GROUP_NEAR);
    const encounter = this.enderEncounter;
    if (encounter.failed && now - encounter.lastAngry > ENCOUNTER_QUIET_MS) encounter.failed = false;
    if (angryAll.length > 0) encounter.lastAngry = now;
    // 12m: the group's count of the ones the reflexes know of, in either profile (mobKnown.ts: seen, heard with nothing
    // between, its hit; the open profile's 10l knowledge is all); the encounter's mark (never twice) reads every angry one.
    const angry = angryAll.filter((e) => mobKnown(bot, e));
    if (angry.length < 2) return null;
    const feet = bot.entity.position;
    // 15c: the enderman fight's kit (endermanKit: one armour piece less than the full kit, the owner's word of 2026-12-01).
    const fullGear = endermanKit(careGearOf(bot));
    const armed = shieldInOffHand(bot) && unarmedFor(Object.keys(countInventory(bot.inventory.slots)), [5, 6, 7, 8].map((s) => bot.inventory.slots[s]?.name ?? null)) === null;
    const base = { angry: angry.length, nearest: angry[0].position.distanceTo(feet), fullGear, armed, failed: encounter.failed };
    // No plan read where even a nook at once would not be the answer (full gear up to the count, a failed one, the knobs'
    // flight and fight).
    if (!nookMayAnswer(base)) {
      const answer = endermanGroupAnswer({ ...base, nook: null });
      return answer ? { ...answer, plan: null, target: angry[0].id } : null;
    }
    // 10u's gates for a nook: on the ground, not sealed, no water, no boat, not walled in; none looked for again for 5 s after
    // one found none to be had.
    let plan: NookPlan | null = null;
    const here = !sealed && bot.entity.onGround && now >= this.nookQuietUntil && !(bot.entity as unknown as { isInWater?: boolean }).isInWater && !(bot as unknown as { vehicle?: unknown }).vehicle && !sealedAround(bot);
    if (here) {
      const cell = { x: Math.floor(feet.x), y: Math.floor(feet.y + 0.2), z: Math.floor(feet.z) };
      plan = nookPlan(nookLookupOf(bot), cell);
      if (!plan) {
        this.nookQuietUntil = now + 5000;
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("nook", `none to be had at (${cell.x}, ${cell.y}, ${cell.z}) with ${angry.length} angry endermen near`);
      }
    }
    const read = endermanGroupAnswer({ ...base, nook: plan ? { why: plan.why, seconds: nookSeconds(plan, (c) => nookDigMs(bot, c)) } : null });
    return read ? { ...read, plan: read.answer === "nook" ? plan : null, target: angry[0].id } : null;
  }

  /** Whether a reaction may start on this target now (handBack.ts): not a third hand-back in 10 s with nothing changed. */
  /** 15f2 (witherPair.ts focusApplies): the focus tactic for a shield fight at one of `name`'s kind: a wither skeleton, the pair's kit, the pair's read. */
  private focusWanted(name: string): boolean {
    return pairFocusKnobs.focus && focusApplies(name, witherPairKit(careGearOf(this.host.bot)), pairReadOf(this.dangerNow()));
  }

  /** 15f2: the low-health cut held off: the focus tactic's first fight under way, the pair's read holding. */
  private focusHeldNow(): boolean {
    return pairFocusKnobs.focus && this.current?.focus === true && pairReadOf(this.dangerNow());
  }

  /** 15f2: the pair's wither skeletons the bot knows of within `within`, alive, in reach or in sight, for focusTargetOf. */
  private pairAbout(within: number): Array<EntityInfo & { inReach: boolean; x: number; z: number }> {
    const { bot } = this.host;
    if (!bot.entity) return [];
    return knownHostiles(bot, within)
      .filter((e) => {
        const entity = bot.entities[e.id];
        return WITHER_PAIR_KINDS.has(e.name) && !!entity && !deathOf(bot, e.id) && !isDead(bot, entity) && (entityInReach(bot, entity).ok || entityInSight(bot, entity));
      })
      .map((e) => ({ ...e, inReach: entityInReach(bot, bot.entities[e.id]).ok, x: e.position.x, z: e.position.z }));
  }

  /**
   * 15f2 (witherPair.ts focusSprints, edge.ts sprintWayClear): a sprint at `id` with the shield down while it is out of the sword's
   * reach and at most FOCUS_SPRINT_MOST off along a clear straight way (no drop that hurts, no lava, fire or water, no edge a push
   * away from the pair or a blaze within 16 reaches within FOCUS_EDGE_KEEP), by the keys (fireWayOut.ts walkToCell, its edge stop
   * on), until it is in reach or FOCUS_SPRINT_MS; its words, "" when none.
   */
  private async focusSprint(ctx: ActionContext, id: number): Promise<string> {
    const { bot } = ctx;
    const mob = bot.entities[id];
    if (!mob?.position || !bot.entity?.onGround) return "";
    const feet = bot.entity.position;
    const distance = Math.hypot(mob.position.x - feet.x, mob.position.z - feet.z);
    const inReach = entityInReach(bot, mob).ok;
    if (inReach) return "";
    const points = sprintPoints(feet, mob.position);
    const pushers = [...this.pairAbout(FOCUS_NEAR).map((e) => ({ x: e.x, z: e.z })), ...knownHostiles(bot, DANGER_SHOOTERS_NEAR, "blaze").map((e) => e.position)];
    const clear = points.length > 0 && sprintWayClear((p) => bot.blockAt(p), feet.y, points, pushers, FOCUS_EDGE_KEEP);
    if (!focusSprints(distance, inReach, clear)) return points.length > 0 && !clear ? `no clear way to sprint at it ${Math.round(distance * 10) / 10} off` : "";
    // Vanilla: no sprint with an item in use; the shield down for the run.
    bot.deactivateItem();
    const last = points[points.length - 1];
    const cell = new Vec3(Math.floor(last.x), Math.floor(feet.y + 0.2), Math.floor(last.z));
    const from = feet.clone();
    const end = await walkToCell(ctx, cell, { ms: FOCUS_SPRINT_MS, sprint: true, done: () => !bot.entities[id] || entityInReach(bot, bot.entities[id]).ok, edgeStops: true });
    const words = `sprinted ${Math.round(bot.entity.position.distanceTo(from) * 10) / 10} at it from ${Math.round(distance * 10) / 10} off (${end})`;
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("pair_focus", words);
    return words;
  }

  /**
   * 15f2, the owner's focus tactic (witherPair.ts): the one to fight first (focusTargetOf: in reach, else the nearer the other is not
   * between), a sprint at it (focusSprint), the shield fight to its death (shield.ts fightWithShield: up until its blow, the sword
   * after), the low-health cut held off meanwhile (focusHeldNow); then, above fleeAt, the other within FOCUS_NEAR the same way; at
   * or under it the end (the tick's low-health rules). Until `until` (epoch ms). Its words: each sprint's and fight's.
   */
  private async focusFight(ctx: ActionContext, first: number, weapon: string | null, until: number, options: MeleeShieldOptions): Promise<string> {
    const { bot } = ctx;
    const words: string[] = [];
    const feet0 = bot.entity.position;
    const pick = focusTargetOf(feet0, this.pairAbout(FOCUS_NEAR));
    let id: number | null = pick?.id ?? first;
    let firstKill = true;
    try {
      for (let round = 0; id !== null && round < 3 && Date.now() < until - 500; round++) {
        const fought: number = id;
        const name = bot.entities[fought]?.name ?? "wither_skeleton";
        if (this.current) this.current.focus = firstKill;
        const sprint = await this.focusSprint(ctx, fought);
        const r = await fightWithShield(ctx, fought, weapon, Math.max(1000, until - Date.now()), options);
        words.push(`${round === 0 ? (fought !== first ? `the ${name} the other is not between first: ` : "") : `then the other ${name}: `}${sprint ? `${sprint}; ` : ""}${r.text}`);
        if (!r.killed) break;
        firstKill = false;
        if (this.current) this.current.focus = false;
        // Then the other, above fleeAt only (at or under it the tick's own low-health rules answer).
        if (bot.health <= fleeAt(bot)) {
          words.push(`health ${Math.round(bot.health)}/20 at fleeAt (${fleeAt(bot)}): the other left to the low-health rules`);
          break;
        }
        const next = focusTargetOf(bot.entity.position, this.pairAbout(FOCUS_NEAR));
        id = next && pairReadOf(this.dangerNow()) ? next.id : null;
      }
    } finally {
      if (this.current) this.current.focus = false;
    }
    return words.join("; ");
  }

  /**
   * 20c2 (farBlaze.ts `afterSalvo`): the blaze to get out of the sight of after its salvo, and the words; null with none. Its
   * salvo over (coverAfterSalvo: nothing coming now, the bot standing, no cage phase), the blaze alive beyond the defend's reach
   * and in sight, no second shooter in sight (the guard's and the break-off's then, as 20c's cover), not answered (once a salvo),
   * the hand-backs' leave (mayReact).
   */
  private salvoCoverNow(sealed: boolean, stand: boolean, stoodMs: number): { id: number; why: string } | null {
    const { bot } = this.host;
    if (!walkOnKnobs.afterSalvo || sealed || stand) return null;
    const now = Date.now();
    const salvo = salvoAtBot(bot, now);
    if (!salvo || !coverAfterSalvo({ sinceSalvoMs: salvo.sinceMs, shotComing: shotComing(bot, true, (e) => mobKnown(bot, e)) !== null, walking: walkingNow(bot), stoodMs, cage: cagePhase(bot) !== null })) return null;
    const blaze = bot.entities[salvo.id];
    if (!blaze?.position || isDead(bot, blaze) || deathOf(bot, blaze.id)) return null;
    const distance = blaze.position.distanceTo(bot.entity.position);
    // Its sight from its eyes (vanilla's line of sight, eye to eye): on 20c's bridge its middle's line to the bot's eyes met the
    // fortress's fence while its eyes saw the bot and shot (the drill's probe: "sight false" through 2 of 4 first salvos).
    if (distance <= DEFEND_RANGE || !inSightOf(bot, blaze.position.offset(0, BLAZE_EYES, 0), bot.entity.position)) return null;
    const shooters = knownHostiles(bot, 24).filter((e) => (NOT_CHASED.has(e.name) || SHOOTERS.has(e.name)) && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
    if (shooters.length >= 2 || !this.mayReact(blaze.id)) return null;
    return { id: blaze.id, why: `a blaze's salvo at the bot from ${Math.round(distance)} blocks over (${salvo.fireballs} fireballs came): out of its sight, not stood in its line for the next` };
  }

  /**
   * The crowd's break-off at this tick, or null (5l, 5n's real loss, 6x's walking shooters, 7d's walls that can go up): health
   * 16 or less with 6 or more lost within 5 s, not sealed, two or more shooters known within 16 in sight, and a way to answer
   * them (the flight from walking shooters where the ground leaves one, else the walls where they go up), the first of them
   * one a reaction may start at. chk3: read for the guard too (crowdFirst.ts).
   */
  private crowdBreakOffNow(hostiles: EntityInfo[], sealed: boolean): CrowdBreakOff | null {
    const { bot } = this.host;
    const lost = healthLost(bot, FAST_LOSS_MS);
    if (!(bot.health <= CROWD_BREAK_OFF_AT && lost >= FAST_LOSS && !sealed && !sealedAround(bot))) return null;
    const crowd = hostiles.filter((e) => (NOT_CHASED.has(e.name) || SHOOTERS.has(e.name)) && e.distance <= 16 && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
    // A mob that strikes at hand is fought first in the walls (bunker), by the shield rule (5r); a
    // dangerous group was run from above. 6x: from shooters that walk, the flight (walkingCrowd), where the terrain
    // leaves a way out (shutInBy); with none the walls here as before.
    const walking = walkingCrowd(crowd) && Date.now() >= this.fleeQuietUntil && !shutInBy(bot, crowd);
    // 7d: the walls only where they can go up (wallsCanGoUp).
    if (crowd.length >= 2 && (walking || (carriedWallBlocks(bot) >= BUNKER_BLOCKS && wallsCanGoUp(bot, "shots"))) && this.mayReact(crowd[0].id)) return { crowd, walking, lost };
    return null;
  }

  private mayReact(id: number): boolean {
    const { bot } = this.host;
    const entity = bot.entities[id];
    if (!entity) return true;
    const hit = lastAttacker(bot);
    return this.handBacks.mayStart(id, Date.now(), hit && hit.id === id ? hit.t : 0, entityInReach(bot, entity).ok);
  }

  /**
   * 26a (creaking.ts creakingToFace): the creaking bound to its heart to face now (awake and known within FACE_RANGE, or one whose
   * blow came within FACE_HIT_MS), or null; after a face_creaking that found no way back, none before creakingAgain but on a blow.
   */
  private creakingNow(): { id: number; why: string } | null {
    const { bot } = this.host;
    if (!creakingKnobs.on || !bot.entity) return null;
    const now = Date.now();
    const hit = lastAttacker(bot);
    const sight = creakingSightOf(bot);
    const seen: CreakingSeen[] = nearbyEntities(bot, { kind: "hostile", maxDistance: FACE_RANGE, name: CREAKING }).map((e) => {
      const entity = bot.entities[e.id];
      return { id: e.id, distance: e.distance, bound: boundAs(entity, sight), active: creakingActive(entity), known: mobKnown(bot, entity, now), hitMsAgo: hit && hit.id === e.id ? now - hit.t : null };
    });
    const face = creakingToFace(seen);
    if (face && now < this.creakingAgain && !seen.some((c) => c.id === face.id && c.hitMsAgo !== null && c.hitMsAgo < 1500)) return null;
    return face;
  }

  private takeOver(name: string, why: string, timeoutMs: number, react: (ctx: ActionContext) => Promise<string | void>, target?: number, waitMs = 4000): Promise<void> {
    // rloop1 (reactionLock.ts): a reaction found circling with nothing changed waits: it does not begin, the tick ends where it
    // would have begun it, and the program has the body. Over at once when the danger acts (lockHolds).
    if (this.lockHolds(name, why, target)) return Promise.resolve();
    // 16f (deepDark.ts): a fight, the cook or a chore that would hold the bot in a sculk shrieker's reach while its warnings are
    // up: out of the reach first (the fight follows outside it); not again soon after a leave that found no way out.
    const { bot: b } = this.host;
    if (SHRIEKER_KEPT_OUT.has(name) && deepDarkKnobs.warned && Date.now() >= this.leaveAgain && b.entity && inWarnedReach(b, b.entity.position) && !wardenKnown(b)) return this.leaveReach(`${name} (${why}) in a sculk shrieker's reach`);
    // 23a (floatingFloor.ts; the owner's words after z23c): on a floating falling floor a reaction that stands steps off it first,
    // a flight or what saves a life runs with the floor's refusals lifted (floorFirst).
    const run = this.floorFirst(name, react);
    const running = this.react(name, why, timeoutMs, run, waitMs, target).finally(() => {
      if (this.takeover === running) this.takeover = null;
      const { bot } = this.host;
      const entity = target === undefined ? undefined : bot.entities[target];
      if (target !== undefined && entity && !isDead(bot, entity)) this.handBacks.ended(target, name, Date.now(), entityInReach(bot, entity).ok);
    });
    this.takeover = running;
    return running;
  }

  /**
   * 23a (floatingFloor.ts; the owner's words of 2026-12-07 after z23c: off such blocks at once, never standing on them, and
   * never frozen by the rule, above all in a flight): `react` as it runs for `name`. What saves a life and the other
   * FLOAT_AT_ONCE: with the floor's refusals lifted, at once; its walk's planner keeps off placements and digs at a floating
   * block (nav.ts), so a way on foot comes first, and its own walls, pillar or hole only where it finds no way. A flight
   * (RUNNING) begun on a floating floor: off it on foot first, never toward a known hostile, when none is at hand (the danger
   * allows it: FLOAT_AT_HAND), then itself; with a hostile at hand or no way off away from them, itself at once, lifted (the
   * lesser harm). Any other (it stands: a fight, a shelter, a chore) begun on a floating floor: off it on foot first
   * (stepOffFloating), then itself; with a hostile at hand, or where no way off was found, itself with the refusals lifted (the
   * lesser harm). After a step off that found no way, none is tried again for FLOAT_QUIET_MS. 23a2: with a hostile at hand on a
   * floor over lava or a drop the health does not outlive, off it first away from the known hostiles (FLOAT_AT_HAND_MS at most),
   * where a floor that holds lies so; else at once, lifted, as before.
   */
  private floorFirst(name: string, react: (ctx: ActionContext) => Promise<string | void>): (ctx: ActionContext) => Promise<string | void> {
    const { bot } = this.host;
    if (name === "off_floating_floor") return react;
    if (RUNNING.has(name)) {
      return async (ctx) => {
        if (!floatingFloorKnobs.stepOff || !standingOnFloating(bot) || Date.now() < this.floatQuietUntil) return liftFloatingRule(bot, () => react(ctx), ctx.signal);
        const threats = knownHostiles(bot, FLOAT_THREAT_RANGE);
        if (threats.some((e) => e.distance <= FLOAT_AT_HAND)) return liftFloatingRule(bot, () => react(ctx), ctx.signal);
        const off = await stepOffFloating(ctx, FLOAT_FLIGHT_MS, threats.map((e) => e.position));
        if (!off.off) this.floatQuietUntil = Date.now() + FLOAT_QUIET_MS;
        return liftFloatingRule(bot, async () => `${off.text}; then ${(await react(ctx)) ?? "done"}`, ctx.signal);
      };
    }
    if (FLOAT_AT_ONCE.has(name)) return (ctx) => liftFloatingRule(bot, () => react(ctx), ctx.signal);
    return async (ctx) => {
      if (!floatingFloorKnobs.stepOff || !standingOnFloating(bot)) return react(ctx);
      if (Date.now() < this.floatQuietUntil) return liftFloatingRule(bot, () => react(ctx), ctx.signal);
      // The band drill's break_off among zombies (floatFloor23a.itest.ts): a step off with one at hand is a walk under its blows.
      const atHand = knownHostiles(bot, FLOAT_AT_HAND);
      if (atHand.length > 0) {
        // 23a2 (floatingStep.ts atHandWayOff): over lava or a drop the health does not outlive, the reaction's own blocks on the
        // floor bring it down with the bot in it (z23c's band): off it first, away from the known hostiles, FLOAT_AT_HAND_MS at
        // most; with no such way off, or over a fall the health outlives, at once as before.
        const away = knownHostiles(bot, FLOAT_THREAT_RANGE).map((e) => e.position);
        const hand = atHandStepKnobs.on && bot.entity ? atHandWayOff((p) => bot.blockAt(p), bot.entity.position, bot.health, away) : null;
        if (!hand) return liftFloatingRule(bot, () => react(ctx), ctx.signal);
        const first = await stepOffFloating(ctx, FLOAT_AT_HAND_MS, away, true);
        const before = `${first.text}, away from the ${atHand[0].name} at hand: ${hand.danger}`;
        if (first.off) return `${before}; then ${(await react(ctx)) ?? "done"}`;
        this.floatQuietUntil = Date.now() + FLOAT_QUIET_MS;
        return liftFloatingRule(bot, async () => `${before}: on with the floor's rules lifted (the lesser harm); ${(await react(ctx)) ?? "done"}`, ctx.signal);
      }
      const off = await stepOffFloating(ctx, FLOAT_FIRST_MS);
      if (off.off) return `${off.text}; then ${(await react(ctx)) ?? "done"}`;
      this.floatQuietUntil = Date.now() + FLOAT_QUIET_MS;
      return liftFloatingRule(bot, async () => `${off.text}: on with the floor's rules lifted (the lesser harm); ${(await react(ctx)) ?? "done"}`, ctx.signal);
    };
  }

  /** 23a (floatingFloor.ts, floatingFloorKnobs.stepOff): standing still on a floating floor FLOAT_STILL_MS with no walk under way: its words, or null. */
  private floatingStill(): string | null {
    const { bot } = this.host;
    const now = Date.now();
    const gap = now - this.floatSeen;
    this.floatSeen = now;
    const e = bot.entity;
    const riding = Boolean((bot as unknown as { vehicle?: unknown }).vehicle);
    const floor = floatingFloorKnobs.stepOff && now >= this.floatQuietUntil && e?.onGround && !riding ? standingOnFloating(bot) : null;
    const walking = !!e && (Math.hypot(e.velocity.x, e.velocity.z) > FLOAT_STILL_SPEED || Boolean((bot as unknown as { pathfinder?: { goal?: unknown } }).pathfinder?.goal));
    // float1 (the owner's word after tobycm1 run 10-r2: "if he wants to build, that is to be cut off and he has to get away"): a
    // block refused there just now (a program's, the walk's scaffolding, a chore's), the way off at once, no still wait.
    const askedAt = float1Knobs.cut ? buildAskedAt(bot) : null;
    if (floor && askedAt !== null && now - askedAt <= FLOAT_ASKED_MS) {
      buildAskedAt(bot, true);
      this.floatSince = null;
      return `${floatingWords(floor)}: a block asked to be placed there was refused, the build cut off`;
    }
    if (!floor || walking) {
      this.floatSince = null;
      return null;
    }
    if (this.floatSince === null || gap > 500) this.floatSince = now;
    if (now - this.floatSince < FLOAT_STILL_MS) return null;
    return `${floatingWords(floor)}, still ${((now - this.floatSince) / 1000).toFixed(1)} s`;
  }

  /**
   * 23a: off the floating floor on foot (floatingStep.ts); with no way found, not again for FLOAT_QUIET_MS. float1
   * (floatingWayOut.ts getOffFloating, float1Knobs.ways): with none on foot, the walk's planner (a jump, a dig into a wall) and
   * an ender pearl, as a player gets off.
   */
  private offFloatingFloor(why: string): Promise<void> {
    return this.takeOver("off_floating_floor", why, float1Knobs.ways ? WAYS_OFF_MS + 1000 : FLOAT_REACTION_MS, async (ctx) => {
      const out = await getOffFloating(ctx);
      if (!out.off) this.floatQuietUntil = Date.now() + FLOAT_QUIET_MS;
      return out.text;
    });
  }

  /** 16f (deepDark.ts): out of the shriekers' reach (deepDarkWalk.ts leaveShriekers); after one that found no way out, not again for LEAVE_AGAIN_MS. */
  private leaveReach(why: string): Promise<void> {
    const state = warningState(this.host.bot);
    return this.takeOver("leave_shriekers", `${why} (warning ${state.level} of 4): out of the shriekers' reach first, walking`, LEAVE_MS, async (ctx) => {
      const text = await leaveShriekers(ctx);
      this.leaveAgain = Date.now() + (text.startsWith("still in") ? LEAVE_AGAIN_MS : 1000);
      return text;
    });
  }

  /** 16f (deepDark.ts): the warden to walk away from quietly: known within QUIET_CLEAR, none of those attacking; or null. */
  private quietFromWarden(sealed: boolean): { id: number; why: string } | null {
    const { bot } = this.host;
    if (!deepDarkKnobs.quiet || sealed || Date.now() < this.quietAgain) return null;
    // mode5: within QUIET_FROM (deepDark.ts quietStartsWithin); the way itself ends QUIET_CLEAR from it.
    const wardens = knownHostiles(bot, QUIET_KNOWN).filter((e) => neverFought(e.name) && boxAway(e.position, bot.entity.position) < quietStartsWithin());
    if (wardens.length === 0 || wardens.some((e) => attacksNow(bot, bot.entities[e.id]))) return null;
    const w = wardens[0];
    const entity = bot.entities[w.id];
    return { id: w.id, why: `${w.name} ${w.distance} blocks away, not attacking yet (${entity ? wardenWords(readWarden(bot, entity)) : "searching"}): away from it quietly, out of its hearing and smell` };
  }

  /**
   * 16k (wardenFlight.ts, the owner's "Yes, block them"): a chore of WARDEN_CHORES (it cooks, digs, builds or crafts, or gathers)
   * waits while a warden is known within WARDEN_CHORE_CLEAR (or was, a moment ago, there): its words, or null.
   */
  private wardenHolds(name: string): string | null {
    if (!WARDEN_CHORES.has(name)) return null;
    const hold = wardenHoldsChores(this.host.bot);
    return hold ? choreHoldText(name, hold) : null;
  }

  /**
   * Why a chore does not begin now, or null: a warden near (16k, wardenHolds), an ancient city's ground under the bot
   * (pass1, cityPass.ts), or the chore circles (stuck1,
   * reactionLoop.ts: it began six times in five minutes for the same reason at one place, and waits). The second only
   * keeps a chore from beginning; one under way is never cut for it.
   */
  private choreHeld(name: string): string | null {
    const warden = this.wardenHolds(name);
    if (warden) return warden;
    const { bot } = this.host;
    // golem1b (golemPhase.ts): nor in the fight with an iron golem, in its task mode: a chore would leave the hole.
    if (golemFight(bot)) return "a fight with an iron golem goes on";
    // pass1 (cityPass.ts): nor on an ancient city's ground, where a sculk sensor hears it.
    const city = WARDEN_CHORES.has(name) ? cityHoldsChores(bot) : null;
    if (city) return city;
    if (stuckBody() !== "on" || !bot.entity) return null;
    return this.loops.held(name, Date.now(), bot.entity.position);
  }

  /**
   * stuck1 (reactionLoop.ts): a chore's start told to the loop watch. One found circling is emitted as the bot's
   * event `reaction_loop`, which no trace takes (the recorder does not forward it), and with the body's part on
   * (BRAIN_STUCK=on or body, stuck4) held from its end on and said once as an event, which the model reads in its
   * next result.
   */
  private noteLoop(name: string, why: string): void {
    const mode = stuckBody();
    const { bot } = this.host;
    if (mode === "off" || !WARDEN_CHORES.has(name) || !bot.entity) return;
    const found = this.loops.started(name, why, Date.now(), bot.entity.position);
    if (!found) return;
    tellTrace(bot, "reaction_loop", { mode, name, starts: found.starts, seconds: Math.round(found.seconds), at: roundPos(found.at), why: why.slice(0, 200) });
    if (mode !== "on") return;
    this.loops.hold(found, Date.now());
    this.host.addEvent("loop_hold", loopWords(found));
  }

  /**
   * rloop1 (reactionLock.ts): whether the reaction waits now: found circling with nothing changed (it began again and again
   * right after its own end, the bot in the same place, no hit taken or dealt, health and inventory the same), for LOCK_RULES'
   * holdMs at most. Its hold is over, said once in the trace, when the bot is hurt, takes a blow on the shield, has less
   * health, is in lava, burns or is out of air, has left the place, the mob it is about has moved, or another mob came near.
   */
  private lockHolds(name: string, why: string, target: number | undefined): boolean {
    const { bot } = this.host;
    if (lockKnobs.mode !== "on" || !this.locks.holding || !bot.entity) return false;
    const answer = this.locks.held(name, why, target, lockNowOf(bot, target));
    if (answer.state === "lifted") tellTrace(bot, "reaction_lock_end", { name, why: answer.why });
    return answer.state === "held";
  }

  /**
   * rloop1 (reactionLock.ts): a reaction's start told to the watch. One found circling is traced ("reaction_lock"), and with
   * RLOOP1 on it waits from its end on and the body says so once as an event, which the model reads in its next result. The
   * run that begins here is not cut for it.
   */
  private noteLock(name: string, why: string, target: number | undefined): void {
    const { bot } = this.host;
    if (lockKnobs.mode === "off" || !bot.entity) return;
    const signs = lockSignsOf(bot, target);
    const found = this.locks.started(name, why, signs);
    if (!found) return;
    const held = lockKnobs.mode === "on";
    tellTrace(bot, "reaction_lock", { mode: lockKnobs.mode, name, starts: found.starts, seconds: Math.round(found.seconds), at: roundPos(found.at), why: why.slice(0, 200), held });
    if (!held) return;
    this.locks.hold(found, signs, lockMobs(bot));
    this.host.addEvent("loop_hold", lockWords(found));
  }

  private async react(name: string, reason: string, timeoutMs: number, react: (ctx: ActionContext) => Promise<string | void>, waitMs = 4000, target?: number): Promise<void> {
    const { bot } = this.host;
    // 9u: the reaction the tick starts right after its answer to a cut was to flee: the flight after the cut (said in its why).
    const afterCutMark = this.cutFlightNext;
    this.cutFlightNext = null;
    // old3b (bruteWalls.ts): the brute's flight, its no-way end's walls held past its limit.
    const heldWalls = this.heldWallsNext && name === "flee";
    this.heldWallsNext = false;
    const why = afterCutMark ? `${reason}; ${afterCutMark.words}` : reason;
    this.acting = true;
    // gap1: the hand-over's hold ends with the next reaction; the shield the defend before left up stays for a defend that fights
    // with it (gapKnobs.keepShield), else down first.
    this.handOverAt = 0;
    if (shieldKeptFor(bot) && !this.keptShieldTaken(name, target)) this.dropKeptShield();
    // 12m: a turn toward a sound gives way to the reaction.
    this.endSoundTurn();
    const controller = new AbortController();
    this.current = { name, controller, ...(heldWalls ? { heldWalls } : {}) };
    this.lastReactionStart = Date.now();
    // 12r: this reaction's own start, for its end's reading (a preempting one's start may come before this one's finally).
    const began = this.lastReactionStart;
    this.unanswered = [];
    // The ground it starts from: no reaction builds the bot more than three above it (climbRule.ts).
    // sync1 (bodyNow.ts): why it began and its limit too, for the model's line of what the body does now.
    setReacting(bot, name, bot.entity ? groundUnderBot(bot) : null, { why, limitMs: timeoutMs });
    // 10s: the air reaction's limit held while it rests in a door's air for the health and makes its way out from under a
    // ceiling after it (underwater.ts doorRestHold, the rest's own limit 60 s): the owner's word, in a door the air full and
    // the health back before it goes on.
    // 11m: the flight's long hold in its walls (wallHold.ts: two or more that strike at them, the window's fight) to its own end.
    // old3b (bruteWalls.ts limitHoldMs): the brute's flight's walls at its no-way end, going up or held, to the hold's own end.
    const atLimit = (): void => {
      const hold = name === "surface" ? doorRestHold(bot) : name === "flee_group" && wallHoldLeftMs(bot) > 0 ? wallHoldLeftMs(bot) + WALL_HOLD_END_MS : limitHoldMs({ held: heldWalls, wallsUp: wallsUp.has(bot), holdLeftMs: wallHoldLeftMs(bot), endMs: WALL_HOLD_END_MS });
      if (hold > 0) timer = setTimeout(atLimit, hold);
      else controller.abort("reflex time limit");
    };
    let timer = setTimeout(atLimit, timeoutMs);
    let ended = "ended before it began";
    // rloop1 (reactionLock.ts): whether this run's start was told to the watch (its end is told only then).
    let lockTold = false;
    // 9m (z9g-s6, hurtStanding.ts): the reaction that holds the bot standing while a mob strikes it is cut at once, its
    // await left behind (no grace), and the next reflex decides (the fight at hand with a weapon: stoodCut, the tick).
    // One begun within STAND_CHAIN_MS of a watched one that ended uncut carries on its window (flights that end at once again
    // and again stand as one).
    const before = this.standCarry;
    this.standCarry = null;
    const carry = before && Date.now() - before.at <= STAND_CHAIN_MS && !DELIBERATE_REACTIONS.has(name) ? { ...before.carry, hits: [...before.carry.hits, ...before.hits] } : null;
    // 9u: the flight after a cut stands where it began too, under 7h's FLIGHT_GAIN from there, however it moves about.
    const from = afterCutMark && bot.entity ? bot.entity.position.clone() : null;
    const stand = new StandWatch(bot, name, () => this.deliberateNow(), (why, since) => {
      this.stoodCut = { at: Date.now(), why, name, since };
      this.choreCutNow = true;
      controller.abort(`hurt standing: ${why}`);
    }, carry, from ? { x: from.x, y: from.y, z: from.z, within: FLIGHT_GAIN } : null).start();
    this.stand = stand;
    if (from) this.cutFlight = { since: stand.since, watch: stand, name, from, at: Date.now() };
    try {
      this.host.interrupt(`reflex ${name}: ${why}`);
      // 13p (letGo.ts, z12d-s8: a baby hoglin's two blows in the wait, the shield down): against a mob at the bot, while the
      // program lets go, its movement stopped at once and the shield up for a fight; the wait itself as it was.
      const mob = target === undefined || !this.host.busy ? undefined : bot.entities[target];
      const plan = mob?.position && bot.entity ? letGoPlan(name, { distance: mob.position.distanceTo(bot.entity.position) }, shieldInOffHand(bot)) : null;
      const face = (): Vec3 | null => {
        const e = target === undefined ? undefined : bot.entities[target];
        return e?.position && !isDead(bot, e) ? e.position.offset(0, (e.height ?? 1) * 0.8, 0) : null;
      };
      const hold = plan && (plan.stop || plan.shield) ? holdWhileLettingGo(bot, this.host.context(controller.signal).hand, name, plan, face, () => this.fall.active) : null;
      // Let the interrupted program let go of the bot before steering it (6j: a creeper's blast waits a quarter second at most).
      const deadline = Date.now() + waitMs;
      try {
        while (this.host.busy && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
      } finally {
        hold?.end();
      }

      // 15l (useSlow.ts): a flight begins with no item in use. Under a use no sprint begins and the keys go at a fifth of the pace;
      // a player lowers the shield (or stops eating) to run. A shield another's end left up (a reaction cut, a guard beside a
      // walk not yet ended by the next tick) would hold the first legs of the flight at a crawl.
      if (RUNNING.has(name) && useSlowKnobs.on && usingItem(bot)) bot.deactivateItem();
      let outcome = "done";
      // 5m: named in the trace while it runs (a hung one is named while it hangs), and ended at its limit plus a grace whatever it awaits.
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("reaction_start", { name, why, limitMs: timeoutMs });
      // stuck1 (reactionLoop.ts): a chore that begins again and again for the same reason at one place.
      this.noteLoop(name, reason);
      // rloop1 (reactionLock.ts): any reaction that begins again and again right after its end with nothing changed.
      this.noteLock(name, reason, target);
      lockTold = true;
      try {
        const cut = stand.cut.then((why) => `cut: ${why}, the bot standing (its await left behind; the next reflex decides)`);
        // old3b (handTake.ts): the reaction's own asks for the hand end on its abort, and take the hand beside a holder that
        // ignores the abort its start sent it.
        const run = withReactionWait(reactionWait(controller.signal), async () => {
          const ctx = this.host.context(controller.signal);
          // mount1 (mount.ts): seated, the body cannot walk (no physics tick): off the seat first, whatever the reaction is.
          await getOutFirst(ctx, `the reflex ${name}`);
          return react(ctx);
        });
        outcome = (await endsAtLimit(Promise.race([run, cut]), controller.signal, REACTION_GRACE_MS)) ?? "done";
      } catch (error) {
        outcome = error instanceof Error ? error.message : String(error);
      }
      // 10g (killLoot.ts): after a fight, the pearl or rod it dropped at hand picked up inside the reaction, before the
      // program that waits for it starts (z10a-s5 at 86.7: the next program began 4 ms after the defend's end, its walk
      // away from the pearl 2.9 blocks off).
      if (KILL_LOOT_AFTER.has(name) && !controller.signal.aborted && !stand.firedWith && bot.health > 0) {
        // The wait for a drop to show only after a kill of a mob that drops them (an enderman, a blaze).
        // 14h: a hoglin's meat too (killLoot.ts HOGLIN_MEAT).
        const looter = outcome.includes("killed") && /\b(enderman|blaze|hoglin)/.test(`${why} ${outcome}`);
        const loot = await this.lootAfterFight(controller.signal, looter);
        if (loot) outcome = `${outcome}; ${loot}`;
      }
      // 7x: a furnace load the reaction left behind (the model's mc.smelt it cut), named with it (cook.ts).
      if (name !== "cook") outcome = withLoadsLeft(bot, outcome, this.lastReactionStart);
      ended = outcome;
      const here = roundPos(bot.entity.position);
      this.host.addEvent(name, `${why}; ${outcome}; now at (${here.x}, ${here.y}, ${here.z}) with health ${Math.round(bot.health)}/20`);
    } finally {
      // ov1: the reaction's end, for the trace's overlay (src/overlay/recorder.ts).
      tellTrace(bot, "reaction_end", { name, outcome: ended.slice(0, 200) });
      // rloop1 (reactionLock.ts): the end, for "right after it".
      if (lockTold) this.locks.ended(Date.now());
      clearTimeout(timer);
      stand.stop();
      if (this.stand === stand) this.stand = null;
      this.standCarry = !stand.firedWith && !DELIBERATE_REACTIONS.has(name) ? { at: Date.now(), carry: stand.carry(), hits: [] } : null;
      // 9u: the flight after a cut that ended uncut where it began (under 7h's FLIGHT_GAIN), no stand of its own in it (the
      // walls, a pillar, the fight at hand), a weapon and a mob that strikes at hand: answered at the next tick as its cut
      // would be, by the fight where it stands (the server test's "fence": "ran 0 blocks ... 4 legs unreachable" at once).
      const flown = this.cutFlight;
      if (flown?.watch === stand && !stand.firedWith && RUNNING.has(name) && bot.entity && bot.health > 0) {
        const gained = bot.entity.position.distanceTo(flown.from);
        if (gained < FLIGHT_GAIN && purposeEndedAt(bot) < flown.at && !standPurpose(bot) && !sealedAround(bot) && chooseWeapon(bot) !== null && mobsAtHand(bot).length > 0) {
          this.stoodCut = { at: Date.now(), why: `it got ${gained.toFixed(1)} blocks from where it began`, name, since: stand.since };
          this.choreCutNow = true;
        }
      }
      // 12r (kinStand.ts): a flight's end read for the stand: failed (a blow of the kin in it, one of them within CLOSE_AGAIN
      // at its end) or not.
      // A flight the hurt watch cut is 9u's chain's (the flight first after a cut, the fight at a second): not read here.
      if (RUNNING.has(name) && !stand.firedWith && bot.entity && bot.health > 0) {
        const kinBlows = this.kinBlows.filter((t) => t >= began).length;
        // 12m: the mobs the bot knows of (mobKnown.ts).
        const closest = knownHostiles(bot, CLOSE_AGAIN).find((e) => STAND_KIN.has(e.name));
        this.kinFlightFailedAt = flightFailed({ kinBlows, closestKin: closest ? closest.distance : null }) ? Date.now() : null;
      }
      stopNavigation(bot);
      this.acting = false;
      this.current = null;
      setReacting(bot, null);
      this.quietUntil = this.choreCutNow ? 0 : Date.now() + 500;
      this.choreCutNow = false;
      // 10z: a reaction that ends with the bot in the lava (cut "in lava") hands straight to escape_lava: the tick now, not
      // up to a quarter second on (the next program waits meanwhile: settled, lavaNext). And one that ends with a mob at hand
      // whose blow's push carries the bot over a deadly edge (z10q-s8 at 115.124: defend "went out of reach" on one zombie,
      // the other's blow came 0.3 s later in the quiet half second, no reaction, and pushed the bot to the frame's rim): no
      // quiet, the tick now (defend's step out of the push first, edge.ts).
      if (this.timer !== null && bot.entity && bot.health > 0) {
        const pushedOver = !inLava(bot) && bot.entity.onGround && this.blowAtRim();
        if (pushedOver) this.quietUntil = 0;
        // old5 (fireNext.ts, 8w's rule for 21b's heal_up meal): a reaction cut by the fire at the feet, the bot still in it:
        // out_of_fire at once, not a quarter second on.
        const fireNext = fireNextNow(controller.signal.reason, inFire(bot));
        // gap1 (handOver.ts gapKnobs.handOver; tobycm1 runs 42, 11-r3, 24): the threat still at the bot (a known striker near,
        // a mob's hit just now, the flight's health with one near): no quiet, the tick now, the next program held while it holds
        // (handOverNext). Not under a preempt (its reaction is chosen already).
        const threat = gapKnobs.handOver && !this.preempting ? this.threatNow() : null;
        let handOver = false;
        if (threat) {
          const now = Date.now();
          this.quietUntil = 0;
          this.handOverAt = now;
          handOver = handOverAtOnce(now, this.lastHandOver);
          if (handOver) {
            this.lastHandOver = now;
            gapTrace(`hand-over: ${name} ended with ${threat}`);
            (bot as unknown as { emit(event: string, what: string): void }).emit("hand_over", `${name} ended with ${threat}${shieldKeptFor(bot) ? ", the shield kept up" : ""}`);
          }
        }
        if (pushedOver || inLava(bot) || fireNext || handOver) setTimeout(() => void this.tick(), 0);
      }
    }
  }
}

/**
 * The health at or below which the bot runs instead of fighting: higher while withering, with
 * two or more hostiles close by, and while burning (all of which keep taking health), at most 12.
 * 6p: at night at the surface higher by the gear's care (caution.ts: 4 more with no armour to speak
 * of, at most 14; 2 more with part armour; none in full gear).
 * 7j: poisoned, the health the poison will still take counts as lost already (poison.ts), past the cap.
 */
function fleeAt(bot: Bot, hostiles?: EntityInfo[]): number {
  const wither = bot.registry.effectsByName?.Wither?.id;
  const effects = bot.entity.effects as unknown as Record<number, unknown> | undefined;
  let at = wither !== undefined && effects?.[wither] ? FLEE_AT_HEALTH_WITHERING : FLEE_AT_HEALTH;
  // Medium and small magma cubes are no crowd (5x, the owner's word): a big one's splits do not cut its fight.
  // 12m: read afresh, the mobs the bot knows of (mobKnown.ts). 12r: the list kept for the rods' care (rodsCareOff).
  const nearList = (hostiles ?? knownHostiles(bot, ATTACKER_RANGE)).filter((e) => e.distance <= ATTACKER_RANGE && !(CUBES.has(e.name) && cubeSize(bot.entities[e.id]) < BIG_CUBE));
  const near = nearList.length;
  if (near >= 2) at += 4;
  if (onFire(bot.entity)) at += 4;
  // Blaze rods carried: out of the fight earlier, to cover and to eat (5j: an n3 run held 4 rods at 3
  // minutes and lost them dying in the fight at health 9; a minute behind blocks costs less).
  // 12r (kinStand.ts rodsCareOff): not in the stand kit with only the walking melee kin near.
  if (bot.inventory.items().some((i) => i.name === "blaze_rod") && !rodsCareOff(standKit(careGearOf(bot)), nearList)) at += 4;
  const care = cautionOf(bot);
  const mark = Math.min(at + care.fleeAtBonus, Math.max(MAX_FLEE_AT_HEALTH, care.fleeAtCap)) + poisonToCome(bot);
  // 22e part two (fightOn.ts, the owner's word: flee only where staying would be deadly, measured with a large buffer): in a melee
  // fight under way with up to three of the zombie's kind or spiders and nothing else near, the mark is what the fight needs.
  if (mark <= 0 || bot.health > mark) return mark;
  const on = fightOnNow(bot);
  return on.on ? Math.min(mark, on.need - 0.01) : mark;
}

// 6x, the owner's flee-first rule at the break-off (z1m-s6, 15.43 min: health 11, 8.5 lost in 5 s to two skeletons'
// arrows in a cave, the bot's own stair the way out; the break-off walled in where it stood, no block went up, and a
// zombie at hand hit it four times in 3 s while it stood and ate). The walls are for where the terrain leaves no way
// out: from shooters that walk (skeletons, strays, bogged, pillagers) the flight first (fleeGroup: back the way it
// came, up its stair, open ground away from them, through or past them when that is the short way), walled in by it
// only with no way out. Hovering ones (a blaze, a ghast) among them: the walls where the bot stands, as 5l and 5n
// measured them (a blaze follows a flight, its fire burns on).

/** Two or more shooters in sight, none of them hovering: the break-off from them is the flight (6x). */
export function walkingCrowd(crowd: ReadonlyArray<{ name: string }>): boolean {
  return crowd.length >= 2 && crowd.every((e) => WALKING_SHOOTERS.has(e.name));
}

/** 9m: a reaction cut for standing hurt turns to the fight at hand only this soon after the cut (the next tick's). */
const STOOD_FIGHT_WITHIN_MS = 1500;

/** A cube this much beyond its touch starts the cube fight (5x): about 4 off for a big one, 3.5 for a medium. */
const CUBE_FIGHT_FROM = 2;
/** An angry enderman closer than this is fought, not climbed away from. */
const CLIMB_ONLY_BEYOND = 4;
/** At low health, armed, a wither skeleton this close is fought, not run from (5j). */
const WITHER_AT_HAND = 2.5;
/** 7l: a lone fast striker stood against at low health this long at most (loneFast.ts). */
const LONE_FAST_MS = 20000;

// ---- 5r: one mob that strikes at hand against a group -------------------------------------------
// 5n's rule (no break-off while a mob that strikes is within 3) was taken back by the A/B at the four
// hard starts: at H the bot fought four wither skeletons at once in a corridor, at J a zombified
// piglin at hand while fight_close went for a blaze. Its reason stays: twice in 5n's first set the
// walls went up with a wither skeleton beside the bot and it killed the bot in them. So: one alone at
// hand is fought with the shield by its kind (fight_close at low health, any kind that strikes, the
// one that hit first; in the walls, bunker's fight at hand); shooters in sight break off as before,
// and in the walls the one at hand is fought first. A dangerous group is run from (readDanger,
// fleeGroup: the owner's direction, below).

/** A mob that strikes (shieldKind "melee") this near is at hand (5r). */
export const MELEE_AT_HAND = 3;
/** A hostile this near that can hurt the bot soon (in sight, a blaze in sight too) is near (5r). */
export const GROUP_NEAR = 5;

// ---- 5r, the owner's direction: away first from a dangerous group -------------------------------
// "When 5 wither skeletons run at you, it makes no sense to keep the shield up and fight, or to block
// a flight. The bot should run away when too many dangerous mobs are near, and fight them again later
// from a distance. The first level of protection is to run, not to wall in; only when there is no way
// out right now it walls in." And: "running through the mobs IS a way out." In 5n's runs and the A/B
// the first lives died fighting groups at hand (H: four wither skeletons in a corridor, the shield up
// facing one; J: a piglin among blazes) and in walls with mobs at hand (B, R136).

/** Mobs that strike within this, in sight or reach, count for the group (5r). */
export const DANGER_NEAR = 10;
/** Shooters in sight within this count for it. */
export const DANGER_SHOOTERS_NEAR = 16;
/**
 * Plain mobs (no shield by the owner's rule) that weigh as one that strikes in a group: a big magma
 * cube's jump hits like a wither skeleton's blow (5u's easy level: four of them hit a flight that did
 * not move from 10 to 0 in 4 s on the magma blocks by a spawner). 5x, the owner's word: medium and
 * small ones are no dangerous group (a medium weighs as a plain mob, half beside one that strikes; a
 * small one nothing): they are fought (fightCubes).
 */
const HEAVY_PLAIN = new Set(["magma_cube"]);
/** A heavy plain mob that weighs as one that strikes: a big cube (5x). */
function heavy(name: string, size: number): boolean {
  return HEAVY_PLAIN.has(name) && size >= BIG_CUBE;
}
/** A magma cube of the smallest size (1: one hit kills it) weighs nothing in a group (5r; its size the entity's metadata 16, none sent for size 1: cubeSize, 5x). */
function tinyCube(entity: Entity | undefined): boolean {
  return entity?.name === "magma_cube" && cubeSize(entity) <= 1;
}
/**
 * 16f (deepDark.ts): what holds the bot where it is and is heard (a fight, the cook, a chore that digs, places or crafts): not
 * started in a sculk shrieker's reach while its warnings are up (out of it first), cut there at a warning.
 */
const SHRIEKER_KEPT_OUT = new Set(["defend", "fight_close", "answer_hit", "hit_back", "fight_shooters", "fight_witch", "fight_cubes", "shoot_back", "endermen", "spiders", "chickens", "cook", "break_spawner", "gather", "pick_up", "clean_up", "leg_logs", "leg_gravel", "arm_up", "early_gear", "better_sword", "diamond_gear", "fill_bucket", "room"]);
/** 16f: after a leave of the shriekers' reach that found no way out, not again for this long. */
const LEAVE_AGAIN_MS = 20000;
/** 16f: after the quiet way ended (the warden far, gone, or its time up), not again for this long. */
const QUIET_AGAIN_MS = 2000;
/** Reactions that hold the bot in place: they give way at once to the flight from a dangerous group (5r). */
// 11d: off_the_rim holds its stand against the mob coming (rimCharge.ts). 11h: show_to_dragon its stand in the dragon's sight.
const HOLDS_IN_PLACE = new Set(["shoot_ghast", "defend", "off_the_rim", "show_to_dragon", "answer_hit", "fight_close", "guard", "shoot_back", "take_cover", "break_off", "climb_away", "clean_up", "gather", "pick_up", "boat_back", "fight_cubes", "chickens", "cook", "endermen", "spiders", "leg_gravel", "sleep", "arm_up", "dig_in", "break_spawner", "fight_witch", "fight_shooters", "fill_bucket", "leg_logs", "nether_food", "dig_out", "heal_up"]);
/** 10g: the fights after which a pearl or rod at hand is picked up inside the reaction (killLoot.ts). */
const KILL_LOOT_AFTER: ReadonlySet<string> = new Set(["defend", "off_the_rim", "answer_hit", "fight_close", "fight_shooters", "fight_witch", "fight_cubes", "shoot_back", "guard", "break_off", "take_cover"]);
/** 10g: a kill's drop shows within this after the fight's end (the item's spawn comes with the death's tick). */
const KILL_DROP_SHOWS_MS = 400;
/** 8v: the skeletons' fight (shooterFight.ts) at most this long; the tick starts it again while it applies. */
const SHOOTER_FIGHT_MS = 45000;
/** 8v3: the trace's "cycle_held" line for one skeleton at most this often (the tick holds the cycle back each look meanwhile). */
const CYCLE_HELD_NOTE_MS = 5000;
/** 10v: the step off a stand a skeleton's push carries over a deadly edge, once in this (the model may walk out again). */
const EDGE_BACK_QUIET_MS = 10000;
/** 11y: the rim watch outlives the tick that renewed it by this (three ticks: a tick's reading in the air or in a hop is none). */
const RIM_WATCH_MS = 750;
/** 11y: a blaze_rim line for the trace at most once in this. */
const RIM_TOLD_MS = 10000;
/** 11y: the step off a blaze's rim, its limit (the step's own 1.5 s and the hand-over). */
const RIM_STEP_HOLD_MS = 3000;
/** 11y: no step off a blaze's rim again within this of the last. */
const RIM_STEP_QUIET_MS = 5000;
/** 6t: the hoglin kind, whose weight in a group is hoglinKnobs.weight. */
const HOGLINS = new Set(["hoglin", "zoglin"]);
/** 8c: the body's quiet chores, cut at once by a hurt or a mob at hand (gearDanger.ts choreCut); arm_up is no chore (it answers a mob). */
// 21b: heal_up (healFirst.ts), the hold to heal with no mob near: given way at once to a hurt or a mob at hand.
// dia1: diamond_gear (diamondGear.ts), as better_sword.
const QUIET_CHORES = new Set(["early_gear", "better_sword", "diamond_gear", "make_sword", "junk_out", "room", "fill_bucket", "leg_logs", "leg_gravel", "end_exit", "dig_out", "nether_gold", "heal_up"]);
/** Reactions that run: no shield goes up beside them (a raised shield slows the bot to a walk; 5r). */
// zone1: leave_bastion, as leave_outpost.
const RUNNING = new Set(["flee", "flee_group", "flee_drowned", "leave_outpost", "leave_bastion", "leave_nest"]);
/**
 * 23a (floatingFloor.ts, reflexes.ts floorFirst): the reactions that go at once on a floating falling floor, with its refusals
 * lifted: what saves a life, the flights, and those that move away or must not wait (the creeper's blast, a web, a ghast's
 * ball, a weak floor under a blast). Every other one stands, and steps off such a floor first.
 */
const FLOAT_AT_ONCE: ReadonlySet<string> = new Set([...LIFE_SAVING, ...RUNNING, "creeper_blast", "cut_web", "leave_web", "put_out_fire", "firm_ground", "quiet_away", "leave_shriekers", "ghast_away", "step_aside", "off_blaze_rim", "climb_away", "boat_back", "eat_burning"]);

export interface DangerRead {
  /** The group: mobs that strike within 10 that can reach the bot, the plain ones with them, shooters in sight within 16; nearest first. */
  members: EntityInfo[];
  /** Its weight: a mob that strikes 1 (an axe 1.5), a plain one 0.5 beside one that strikes, shooters 0.5 each up to 1. */
  score: number;
  /** The weight run from at this health: 3 at 14 or more, 2 from 8, 1.5 below (4 less alight, 4 less withering). */
  need: number;
  flee: boolean;
  /** 6p: the weight of a plain mob that counted as one that strikes (the night's care), when one did. */
  plainStrike?: number;
  /** 6x: the walking shooters that led the group because the bot is bare (caution.ts bareShooters), when any did. */
  bareLead?: number;
  /** 7j: the health the poison will still take, counted as lost for the need, when the bot is poisoned. */
  poisoned?: number;
  /** 7z: the plain mobs at hand that made a crowd to run from (plainCrowd.ts), when they did. */
  crowd?: number;
  /** 10m: the zombies of a wave out of full gear that made the group (zombieWave.ts), when they did. */
  wave?: number;
}

/**
 * Whether the mobs about the bot are too many to fight (5r, pure for the tests): `kindOf` the shield's
 * kind of each, `canHurt` whether one that walks can reach the bot soon (in sight or in reach),
 * `seen` whether a shooter sees it. A group needs a mob that strikes and a second member: one alone at
 * hand is fought with the shield, shooters alone are the shooter rules' (cover, the bow, the walls).
 * 6x, `bare` (caution.ts bareShooters: no armour to speak of, anywhere): a walking shooter in sight leads a
 * group too, it and the plain mobs with it weighing BARE_WEIGHT each (up to BARE_SHOOTERS shooters).
 * 7z (plainCrowd.ts): plain mobs that strike count by their number at hand: three within 3, or two with a shooter in
 * sight, are a group too, one more of each `armoured`; not with `crowdOff` (dangerNow: 6a's passage, 7h's place).
 * 8o: silverfish at hand by their own measure (plainCrowd.ts silverfishCrowd): a group only past the 12 measured.
 * 8p, the owner's word (plainCrowd.ts kitFights): with `fullKit` a crowd of zombies only, no shooter in sight and no
 * silverfish at hand, at most 5 zombies within 16, is none. husk1: husks count as zombies there (kitKind).
 * 10m, the owner's word (zombieWave.ts): `wave`, the zombies of a wave the bot met out of full gear below ground (one
 * after another from the same place, one of them about now): WAVE_GROUP or more are a group too (the crowd's flight);
 * not with `crowdOff`.
 * 10p (witherPair.ts witherPairFights, for the owner to confirm): with `fullKit` a group of wither skeletons only, no
 * shooter in sight, at most 2 of them within 16, is none (fought one at a time by the shield rule).
 * 12r (piglinPair.ts piglinGroupFights): with `fullKit` a group of piglins with swords only, no shooter in sight, at most
 * PIGLINS_MOST of them within 16, is none (fought one at a time by the shield rule). pig1 (tobycm1 run 42): crossbow piglins
 * among them too (piglinKnobs.crossbows; bows3's cycle fights those).
 * 15i, the owner's word (creeper.ts kitMeetsCreepers): `creeperStand`, the full kit: creepers weigh nothing and are no member.
 * 16t (loneStriker.ts farFromKitLone, z16d-s5): `kitLone`, the full kit above the defend's low-health cut: beside 11g's lone
 * wither skeleton a blaze in sight beyond the defend's reach weighs nothing (11g's: beyond 10).
 * 20c (loneStriker.ts skeletonBesideLone, z20f-s7): `skeletonLone`, the lone stand's kit with a shield: beside the lone wither
 * skeleton one skeleton weighs nothing, near or far, at any health (the owner's word: not an open flight).
 */
export function readDanger(
  hostiles: EntityInfo[],
  kindOf: (e: EntityInfo) => ShieldKind,
  canHurt: (e: EntityInfo) => boolean,
  seen: (e: EntityInfo) => boolean,
  state: { health: number; burning: boolean; withering: boolean; poisoned?: number; nether?: boolean; plain?: { strikes: boolean; weight: number }; bare?: boolean; crowdOff?: boolean; armoured?: boolean; fullKit?: boolean; pairKit?: boolean; wave?: number; endermanFight?: boolean; shield?: boolean; threeEdge?: string | null; threeKit?: boolean; creeperStand?: boolean; kitLone?: boolean; skeletonLone?: boolean; crowdAt?: number },
  /** A cube's size (1, 2, 4); unknown: 4 (5x). */
  sizeOf: (e: EntityInfo) => number = () => 4
): DangerRead {
  let strikers = 0;
  let plain = 0;
  let plainN = 0;
  let shooters = 0;
  let walkers = 0;
  let crowd = 0;
  let silverfish = 0;
  // 8p, the owner's word (plainCrowd.ts kitFights): the crowd at hand by name and the zombies near (the whole list: within
  // the read's 16), for the full kit's fight.
  const kitCrowd: string[] = [];
  let kitZombies = 0;
  // 10p: the wither skeletons in the whole list (within the read's 16), for the full kit's fight with a pair.
  let withersNear = 0;
  // 12r: the piglins in the whole list (within the read's 16), for the full kit's fight with a pair (piglinPair.ts).
  let piglinsNear = 0;
  // 11g (loneStriker.ts): the members that strike of the kind the lone rule is for.
  let loneN = 0;
  let members: EntityInfo[] = [];
  for (const e of hostiles) {
    if (NO_MELEE.has(e.name) || LEFT_TO_THE_PROGRAM.has(e.name)) continue;
    // 15i, the owner's word (creeper.ts kitMeetsCreepers): in the full kit a creeper is no part of a group to run from.
    if (state.creeperStand && e.name === "creeper") continue;
    // husk1 (plainCrowd.ts kitKind): husks counted with the zombies.
    if (kitKind(e.name)) kitZombies += 1;
    if (WITHER_PAIR_KINDS.has(e.name)) withersNear += 1;
    if (PIGLIN_KINDS.has(e.name)) piglinsNear += 1;
    const kind = kindOf(e);
    if (kind === "projectile") {
      if (e.distance <= DANGER_SHOOTERS_NEAR && seen(e)) {
        if (state.bare && WALKING_SHOOTERS.has(e.name)) walkers += 1;
        else shooters += 1;
        members.push(e);
      }
      continue;
    }
    if (e.distance > DANGER_NEAR || !canHurt(e)) continue;
    // A small cube weighs nothing (5r's tiny ones, now any of size 1).
    if (HEAVY_PLAIN.has(e.name) && sizeOf(e) <= 1) continue;
    // 10m3 (hurtStanding.ts cutCrowdKnobs.wide): `crowdAt`, the crowd's reach at a cut (the knockback's block wider), when given.
    if (inCrowd(e, kind, state.crowdAt)) {
      crowd += 1;
      kitCrowd.push(e.name);
    }
    if (e.name === "silverfish" && kind === "plain" && e.distance <= CROWD_AT_HAND) silverfish += 1;
    // 6t: a hoglin's (a zoglin's) weight in the group, measured in hoglin.itest (hoglinKnobs).
    if (kind === "melee" || heavy(e.name, sizeOf(e))) {
      strikers += HOGLINS.has(e.name) ? hoglinKnobs.weight : 1;
      if (LONE_KINDS.has(e.name)) loneN += 1;
    } else if (kind === "axe" || e.name === "polar_bear") strikers += 1.5;
    // 6p: at night at the surface with little armour a plain mob (a zombie, a spider) strikes as one in a group (caution.ts).
    else if (state.plain?.strikes) strikers += state.plain.weight;
    else {
      plain += 0.5;
      plainN += 1;
    }
    members.push(e);
  }
  // 6x: bare, the walking shooters in sight lead (two skeletons and a zombie: 3, run from at full health).
  const led = Math.min(BARE_SHOOTERS, walkers) * BARE_WEIGHT;
  const plainPart = led > 0 ? plainN * BARE_WEIGHT : strikers > 0 ? plain : 0;
  // 7j: poisoned, what the poison will still take is lost already (poison.ts).
  const h = state.health - (state.burning ? 4 : 0) - (state.withering ? 4 : 0) - (state.poisoned ?? 0);
  // 21b K3 (healFirst.ts noShieldNeed, healFirstKnobs.noShieldBar; the owner's word): no shield carried, in the Nether, a Nether
  // striker in the group: the bar one blow lower (z21g: two wither skeletons weighed 2 under the bar of 3 at 19, the defend with
  // no shield followed).
  const need = noShieldNeed(h >= 14 ? 3 : h >= 8 ? 2 : 1.5, state.nether === true && noShieldNether(members.map((e) => e.name), state.shield === true, "the_nether"));
  const plainStruck = state.plain?.strikes && members.some((e) => kindOf(e) === "plain" && !heavy(e.name, sizeOf(e)));
  const silverfishMany = !state.crowdOff && silverfishCrowd(silverfish);
  // 8p, the owner's word: the full kit fights a crowd of up to five zombies (no shooter, nothing else in it: no silverfish
  // at hand either, 8o's own measure being for silverfish alone).
  const kitFight = state.fullKit === true && silverfish === 0 && kitFights(kitCrowd, kitZombies, shooters + walkers);
  // 10m: a wave out of full gear (the caller reads it: zombieWave.ts), its zombies in the list.
  const waved = !state.crowdOff && (state.wave ?? 0) >= WAVE_GROUP && members.some((e) => WAVE_KINDS.has(e.name));
  const crowded = (!state.crowdOff && plainCrowd(crowd, shooters + walkers, state.armoured) && !kitFight) || silverfishMany || waved;
  // 11g (loneStriker.ts, z10v-s8): beside one wither skeleton alone, a shield carried, the blazes in sight beyond 10 weigh
  // nothing (a flight does not take the bot out of their reach, and it drops the shield): the skeleton is fought.
  // 16t (loneStriker.ts farFromKitLone, z16d-s5): `kitLone`, the full kit above the defend's low-health cut (the caller's
  // reading): a blaze in sight beyond the defend's reach weighs nothing beside it either.
  if (loneStriker({ lone: loneN, strikeWeight: strikers, plain: plainN, walkers, crowded, shield: state.shield === true })) {
    const far = members.filter((e) => kindOf(e) === "projectile" && (farFromLone(e) || farFromKitLone(e, state.kitLone === true)));
    // 20c: one skeleton beside it (two or more: as before).
    const skeletons = members.filter((e) => kindOf(e) === "projectile" && !far.includes(e) && skeletonBesideLone(e, state.skeletonLone === true));
    if (skeletons.length === 1) far.push(skeletons[0]);
    if (far.length > 0) {
      members = members.filter((e) => !far.includes(e));
      shooters -= far.length;
    }
  }
  const score = strikers + led + plainPart + Math.min(2, shooters) * flightKnobs.blazeWeight;
  // 10p (witherPair.ts, for the owner to confirm): the full kit fights up to two wither skeletons, nothing else in the group.
  // 12x: `pairKit`, the pair's kit (witherPairKit: the full kit, or a stone sword in its armour and shield, the owner's word), when given.
  const pairFight = witherPairFights(members.map((e) => e.name), withersNear, shooters + walkers, state.pairKit ?? state.fullKit === true);
  // 14u (witherThree.ts `stand`, the owner's word of 2026-11-30: "maybe even fight them with a shield"): the full kit fights
  // three wither skeletons alone too, one at a time by the shield rule (the defend reflex), with the arm on.
  // Its kit read as 13u's lone stand reads it (`threeKit`: a worn piece counts while it has 5 uses left), when given.
  const threeFight = witherThreeStands(members.map((e) => e.name), withersNear, shooters + walkers, state.threeKit ?? state.fullKit === true, state.threeEdge ?? null);
  // 10u (endermanGroup.ts, its "fight" answer): an enderman group fought one at a time by the shield rule. 12l: the group's
  // answer (endermanGroupAnswer: full gear up to the count, or above it with no time for a nook) given by the caller.
  const enderFight = endermanGroupFights(members.map((e) => e.name), shooters + walkers, state.endermanFight === true);
  // 12r (piglinPair.ts, z11l-s5): the full kit fights up to three piglins with swords, nothing else in the group; pig1 (tobycm1
  // run 42): crossbow piglins among them too.
  const pigFight = piglinGroupFights(members.map((e) => e.name), piglinsNear, shooters + walkers, state.fullKit === true);
  return { members, score, need, flee: ((strikers > 0 || led > 0) && members.length >= 2 && score >= need && !pairFight && !threeFight && !enderFight && !pigFight) || crowded, ...(crowded ? { crowd: crowd + (silverfishMany ? silverfish : 0) } : {}), ...(waved ? { wave: state.wave } : {}), ...(plainStruck ? { plainStrike: state.plain!.weight } : {}), ...(led > 0 ? { bareLead: walkers } : {}), ...(state.poisoned ? { poisoned: state.poisoned } : {}) };
}

/** 6p: the plain mobs' part in the group read by the night's care (caution.ts); undefined as by day. */
function plainCare(c: Caution): { strikes: boolean; weight: number } | undefined {
  return c.plainStrikes ? { strikes: true, weight: c.plainWeight } : undefined;
}

/** The group in a line: "3 wither_skeleton (nearest 1.2), 2 blaze; weight 4 of 2 (health 11, on fire)". */
function dangerText(d: DangerRead): string {
  const byName = new Map<string, { n: number; nearest: number }>();
  for (const e of d.members) {
    const k = byName.get(e.name) ?? { n: 0, nearest: e.distance };
    k.n += 1;
    k.nearest = Math.min(k.nearest, e.distance);
    byName.set(e.name, k);
  }
  const list = [...byName.entries()].map(([name, k]) => `${k.n} ${name} (nearest ${k.nearest})`).join(", ");
  return `${list}; weight ${d.score} of ${d.need}${d.plainStrike ? `; at night with little armour a plain mob weighs ${d.plainStrike}` : ""}${d.bareLead ? `; no armour: the shooters lead, ${BARE_WEIGHT} each and the plain ones with them` : ""}${d.poisoned ? `; poisoned: ${d.poisoned} more to lose, counted as lost` : ""}${d.wave ? `; a wave: ${d.wave} zombies one after another from the same place, out of full gear` : d.crowd ? `; a crowd: ${d.crowd} plain mobs at hand` : ""}`;
}

/**
 * 5x, the blazes in a flight (5r's open item 1: flights from one or two wither skeletons with blazes
 * died in the hard level and at G and H, the fireballs landing with the shield down while the bot ran),
 * as knobs for the measurement: `shieldStops`, a stop to raise the shield against a fireball coming (or
 * a blaze's burst due within 6) when no mob that strikes is within 3; `mobStepCost`, what a step within
 * 2 of a mob that strikes costs the flight's walk (so "through them" only when clearly shorter);
 * `blazeWeight`, a shooter's weight in the group (two at most count).
 */
// Measured (blazeFlight.itest, twice three runs each way): the stops and the dearer steps ended the flights
// at 13.4 on average against 5r's flight's 15.4, with as many fireballs and more of the skeleton's blows;
// the walls (blazes weighing nothing) lost three of six. So both off, the blazes' weight as 5r's.
export const flightKnobs = { shieldStops: false, mobStepCost: 0, blazeWeight: 0.5 };
/** 6t: a hoglin's (a zoglin's) weight in the group read (readDanger), for the measurement in hoglin.itest. */
export const hoglinKnobs = { weight: 1 };
/**
 * 13w (z13l-s7, 6.1 min, "shot by Pillager" in a desert with 2 sand and no weapon; docs/phases/13w.md): a walking shooter
 * (caution.ts WALKING_SHOOTERS: a skeleton, a stray, a bogged, a pillager) and a bare bot. The owner's rule, flee first and
 * fight only with a way to win: bare hands have none against a shooter that keeps its distance.
 * - `flee`: hit by one from beyond the defend reflex's ATTACKER_RANGE (8) but within its shots' (16), the bare flight, not
 *   the defend reflex's chase (the run: "attacked by pillager from 8.1 blocks", 17 s of arrows chasing it bare-handed;
 *   again "from 14.3 blocks" 0.7 s after a flight had ended, back toward it).
 * - `sight`: that flight ends only out of its sight or BARE_SHOOTER_RANGE off (the run's ended 14 off in its sight:
 *   "no hostile within 14 blocks any more", and the next arrow came).
 * - `coverSide`: take_cover's spot not one whose way leads nearer the shooter (the run's at health 7 ran 17 east past
 *   the pillager, up the dune on its side, in its sight: two arrows, dead); with none on the bot's side, the same flight.
 * - `rest`: bare, no rest after that cover while one sees the bot within BARE_SHOOTER_RANGE (the drill's cover case: the way
 *   west, then the rest 7.4 off in the pillager's sight, dead in 16 s): the reaction ends and the next one moves on.
 * Off: as before, for the drill's line against fix.
 */
export const bareShooterKnobs = { flee: true, sight: true, coverSide: true, rest: true };
/** 13w: a walking shooter's shots reach this far; the bare flight from one ends beyond it or out of its sight. */
export const BARE_SHOOTER_RANGE = 24;
/** 13w: the walking shooter a bare flight runs from (bareShooterKnobs.sight), for stillNear. 17a: the shooters (the pillagers' pair). */
const bareFlightFrom = new WeakMap<Bot, ReadonlySet<number>>();

/**
 * 14k3 (witherClimb.ts witherClimbKnobs.atLeg): the low-health flight from a wither skeleton not climbed from, the read at each
 * leg's end (fleeToRefuge's, the flight by direction's) whether the flight ends there for the climb after it.
 */
const witherLegStop = new WeakMap<Bot, () => boolean>();
/** 17a: the pair's flight (pillagers.ts pairFlight) at most this long (13w's bare flight's 15 s and the hand-over). */
const PAIR_FLIGHT_MS = 20000;

/** How far a flight looks for those it runs from: 4 past its end; 13w: a bare flight from a walking shooter, past BARE_SHOOTER_RANGE. */
function flightWindow(bot: Bot, safe: number): number {
  // mode5 (wardenRun.ts): the flight before a run weighs the warden it runs from, which is still out of its boom's reach.
  return Math.max(FLEE_DISTANCE, safe, bareFlightFrom.has(bot) ? BARE_SHOOTER_RANGE : 0, runExpected(bot) ? RUN_FROM : 0) + 4;
}

/** 13w: a known walking shooter within BARE_SHOOTER_RANGE that sees the bot (from its eyes), the nearest. */
function walkingShooterSees(bot: Bot): EntityInfo | undefined {
  return knownHostiles(bot, BARE_SHOOTER_RANGE).find((e) => {
    if (!WALKING_SHOOTERS.has(e.name)) return false;
    const shooter = bot.entities[e.id];
    return !!shooter?.position && inSightOf(bot, shooter.position.offset(0, (shooter.height ?? 1.8) * 0.85, 0), bot.entity.position);
  });
}

/**
 * 13w: whether a way from `from` to `to` comes nearer the shooter at `shooter` than `from` is (the closest point of the
 * straight line, across), by more than `slack`. Pure.
 */
export function wayNearerShooter(from: { x: number; z: number }, to: { x: number; z: number }, shooter: { x: number; z: number }, slack = 0.5): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length2 = dx * dx + dz * dz;
  const now = Math.hypot(shooter.x - from.x, shooter.z - from.z);
  if (length2 < 1e-6) return false;
  const t = Math.max(0, Math.min(1, ((shooter.x - from.x) * dx + (shooter.z - from.z) * dz) / length2));
  const closest = Math.hypot(from.x + dx * t - shooter.x, from.z + dz * t - shooter.z);
  return closest < now - slack;
}
/** A flight's stops for the shield: at most this long in all. */
const FLIGHT_SHIELD_MS = 4000;

/** The flight's legs end once no dangerous mob is this near, or after FLIGHT_MS (5r). */
const FLIGHT_SAFE = 14;
const FLIGHT_MS = 20000;
const FLIGHT_LEG_MS = 8000;
/** A flight walling in where there was no way out, its walls going up or held (5x: the settle limit waits for it). */
const wallsUp = new WeakSet<Bot>();
/** Walled in with no way out: held there at most this long while the group stands round the walls (5r). */
const WALL_HOLD_MS = 60000;
/** 11m: past the long hold's end, the reaction's limit leaves this for the window's shut and the words. */
const WALL_HOLD_END_MS = 4000;
/** 11m: a fight by the shield rule with one inside the walls, at most this long before the hold looks again. */
const INSIDE_FIGHT_MS = 6000;
/** After the flight: the bow at one coming, a meal, at most this long, until one comes within AFTER_FLIGHT_NEAR. */
const AFTER_FLIGHT_MS = 15000;
/** While the wither effect lasts after a flight, up to this long (5x). */
const AFTER_WITHER_MS = 22000;
const AFTER_FLIGHT_NEAR = 6;
/** 7c, 7j: the seal behind a flight's legs (sealBehind.ts SealWatch), its group `group`; 10m: `also`, the kinds besides walking shooters it is put in against (a wave's zombies). */
function flightSeal(bot: Bot, group: () => EntityInfo[], also?: ReadonlySet<string>): SealWatch {
  return new SealWatch(bot, { reach: (l, f) => reachableCells(l, f, 1500, 32), pocket: FLIGHT_POCKET, blocks: CLIMB_BLOCKS, group, ...(also ? { also } : {}) });
}

/** 11m: a shooter (a blaze, a skeleton) in sight within 16: no window in the walls then (the shield is for its shots). */
function shooterInSightNear(bot: Bot): boolean {
  return nearbyEntities(bot, { kind: "hostile", maxDistance: DANGER_SHOOTERS_NEAR }).some((e) => shieldKind((bot.entities[e.id] ?? e) as never) === "projectile" && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
}

/**
 * cell1 (ownCell.ts): the mobs about the bot as the rule of the own cell reads them: hostile by the body's read, of any kind
 * (a small magma cube marked), calm and to spare or not (spareInCell), and how long ago each one's last hit on the bot was
 * (recentHits: the server's word of who dealt a hurt, an arrow's its shooter); witch1: and the bot's last harm that names no
 * one (unnamedHarm.ts).
 */
function cellMobsOf(bot: Bot, now = Date.now()): CellMob[] {
  const hits = recentHits(bot, ATTACKS_WITHIN_MS, now);
  const mobs: CellMob[] = [];
  for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: MELEE_AT_HAND })) {
    const entity = bot.entities[e.id];
    if (!entity?.position || isDead(bot, entity)) continue;
    const last = hits.filter((h) => h.id === e.id).pop();
    // witch1 (unnamedHarm.ts): the bot's last harm that names no one, which ownCell.ts counts for the kinds that harm so.
    mobs.push({ id: e.id, name: e.name, x: entity.position.x, y: entity.position.y, z: entity.position.z, height: entity.height ?? 1.8, hostile: true, smallCube: smallMagmaCube(entity), spared: spareInCell(bot, entity), struckAgo: last ? now - last.t : null, unnamedAgo: unnamedHarmAgo(bot, now) });
  }
  return mobs;
}

/** cell1: how often the flight is looked at for walls round the bot with a mob that attacks it in its own cell (fleeOrCellFoe). */
const CELL_FOE_LOOK_MS = 100;

/**
 * cell1 (ownCellKnobs.start; ownCell.ts, docs/phases/cell1.md): the flight `run`, not begun or cut where walls stand round the bot
 * (sealedAround: no walk leaves its cell) and a hostile mob that attacks it stands in its own cell (ownCellFoe, "walled"):
 * looked at as it begins and each CELL_FOE_LOOK_MS of it. Its words, or the words of the cut; the caller's ownCellFight at the
 * flight's end fights that mob then. The knob off, or `fight` off: the flight as the line runs it.
 */
async function fleeOrCellFoe(ctx: ActionContext, run: (ctx: ActionContext) => Promise<string>): Promise<string> {
  const { bot } = ctx;
  if (!ownCellKnobs.fight || !ownCellKnobs.start) return run(ctx);
  const foeNow = (): { name: string } | null => (!!bot.entity && bot.health > 0 && sealedAround(bot) ? ownCellFoe({ flight: "walled", feet: feetCellOf(bot), mobs: cellMobsOf(bot) }) : null);
  const at0 = foeNow();
  if (at0) return `walls round the bot and a ${at0.name} that attacks it in its own cell: no flight`;
  const t0 = Date.now();
  const leg = new AbortController();
  const onAbort = (): void => leg.abort(ctx.signal.reason);
  if (ctx.signal.aborted) leg.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", onAbort, { once: true });
  let cut: { name: string } | null = null;
  const look = setInterval(() => {
    if (cut || leg.signal.aborted) return;
    cut = foeNow();
    if (cut) leg.abort("cell1: walls round the bot and a mob that attacks it in its own cell");
  }, CELL_FOE_LOOK_MS);
  try {
    return await run({ ...ctx, signal: leg.signal });
  } catch (error) {
    if (!cut || ctx.signal.aborted) throw error;
    stopNavigation(bot);
    bot.clearControlStates();
    return `the flight cut after ${Math.round((Date.now() - t0) / 100) / 10} s: walls round the bot and a ${(cut as { name: string }).name} that attacks it in its own cell`;
  } finally {
    clearInterval(look);
    ctx.signal.removeEventListener("abort", onAbort);
  }
}

/**
 * cell1 (ownCell.ts, docs/phases/cell1.md): at a flight's end, how it was not possible (walls round the bot, or held by the
 * lock `lock` within HELD_WITHIN of `from`) and, with a hostile mob that attacks the bot in its own cell, the fight against
 * it there (fightInOwnCell). Its words, "" where the flight was possible, no such mob stands there, or the knob is off.
 * witch1: `lock` null for a flight under no cave lock (the witch's go_below): only the walls round the bot count.
 */
async function ownCellFight(ctx: ActionContext, lock: CaveLock | null, from: Vec3): Promise<string> {
  const { bot } = ctx;
  if (!ownCellKnobs.fight || !bot.entity || bot.health <= 0) return "";
  const flight: FlightEnd | null = sealedAround(bot) ? "walled" : lock && heldByCaveLock(lock.refused(), bot.entity.position.distanceTo(from)) ? "held" : null;
  const foe = ownCellFoe({ flight, feet: feetCellOf(bot), mobs: cellMobsOf(bot) });
  if (!foe || flight === null) return "";
  const stillIn = (): boolean => {
    const entity = bot.entities[foe.id];
    return !!entity?.position && !!bot.entity && inOwnCell(feetCellOf(bot), { x: entity.position.x, y: entity.position.y, z: entity.position.z, height: entity.height ?? 1.8 });
  };
  return fightInOwnCell(ctx, foe, flight, stillIn);
}

/**
 * wall1 (wallHold.ts strikerInside): the mob that strikes in the cell of the bot's walls, nearest first: 11m's kinds
 * (strikersAtWalls) and, with wallHoldKnobs.insidePlain, a plain one that strikes at hand (plainStriker: a zombie, a spider).
 */
function insideStrikerOf(bot: Bot, cell: { x: number; y: number; z: number }): EntityInfo | undefined {
  const keptOut = new Set(strikersAtWalls(bot).map((e) => e.id));
  const mobs = nearbyEntities(bot, { kind: "hostile", maxDistance: AT_WALLS }).map((e) => ({ ...e, width: bot.entities[e.id]?.width ?? 0.7, keptOut: keptOut.has(e.id), plain: plainStriker(bot, e) }));
  return strikerInside(cell, mobs);
}

/** 11m: the mobs that strike at the walls (wallHold.ts strikersAtWalls) as the window reads them (wallWindow.ts). */
function windowMobsOf(bot: Bot): WindowMob[] {
  return strikersAtWalls(bot).map((e) => ({ id: e.id, name: e.name, x: e.position.x, y: e.position.y, z: e.position.z, height: windowHeightOf(bot.entities[e.id], e.name) }));
}

/** A mob's height for the window: a cube's by its size (0.52 a size), else the entity's. */
function windowHeightOf(entity: Entity | undefined, name: string): number {
  if (CUBES.has(name)) return 0.52 * cubeSize(entity);
  return entity?.height ?? 1.8;
}

/** 11m: a hostile mob near that passes a window a block high (a small cube, a silverfish): no window then. */
function passesWindowNear(bot: Bot): boolean {
  return nearbyEntities(bot, { kind: "hostile", maxDistance: 6 }).some((e) => windowHeightOf(bot.entities[e.id], e.name) <= WINDOW_PASSES);
}

/**
 * 10m: the refuge pick's own way (zombieWave.ts OwnWay) from the trail: its cells the own way, an open cave's by 8u's test
 * (bareCave.ts caveCellTest, the body's cells: inCaveAt) the cave's.
 */
function ownWayOf(lookup: CellLookup, trail: ReadonlyArray<Vec3Like>): OwnWay {
  const own = trailCells(trail);
  const isCave = caveCellTest(lookup);
  return { own: (c) => own.has(`${c.x},${c.y},${c.z}`), cave: (c) => inCaveAt(isCave, lookup, c.x + 0.5, c.y, c.z + 0.5) };
}

/** The walking rules for a flight: no digging and no blocks placed (a flight that stops to dig holds the bot in place), sprinting; the rim, lava and drop rules as ever. A copy. */
function flightMovements(usual: Movements, strikers: ReadonlyArray<{ x: number; y: number; z: number }> = [], from?: { x: number; z: number }): Movements {
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
  m.canDig = false;
  m.allow1by1towers = false;
  m.allowSprinting = true;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  // 5x: a step within 2 of a mob that strikes costs more (not those the bot stands by already).
  const by = strikers.filter((h) => !from || Math.hypot(h.x - from.x, h.z - from.z) > 2.5);
  if (by.length > 0 && flightKnobs.mobStepCost > 0) {
    type Step = (block: { position?: Vec3 }) => number;
    const near: Step = (block) => {
      const p = block.position;
      if (!p) return 0;
      return by.some((h) => Math.abs(p.y - h.y) <= 2 && Math.hypot(p.x + 0.5 - h.x, p.z + 0.5 - h.z) <= 2) ? flightKnobs.mobStepCost : 0;
    };
    const steps = (usual as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep ?? [];
    (m as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep = [...steps, near];
  }
  return m;
}

/** 22e (fleeAway.ts): the leg's walking rules with every cell toward a known hostile (`barred`) shut. Changes the copy it is given. */
function awayMovements(m: Movements, barred: (x: number, y: number, z: number) => boolean): Movements {
  type Step = (block: { position?: Vec3 }) => number;
  const shut: Step = (block) => {
    const p = block.position;
    return p && barred(p.x, p.y, p.z) ? FORBIDDEN : 0;
  };
  const steps = (m as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep ?? [];
  (m as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep = [...steps, shut];
  return m;
}
/** 22e2: a copy of `m` (the body's own rules, not changed), for a walk's shut cells (awayMovements). */
function copyMovements(m: Movements): Movements {
  return Object.assign(Object.create(Object.getPrototypeOf(m)) as Movements, m);
}
/** 22e: the leg's way ahead read this often against the known hostiles. */
const AWAY_LOOK_MS = 250;
/** 22e: the last resort's fight with the shield up (no way away, no walls round the bot), at most this long. */
const AWAY_FIGHT_MS = 10000;

/**
 * 22e (fleeAway.ts, the owner's word "fight as a last resort"): no way away from them and no walls round the bot: the nearest that
 * strikes within 4 met by the shield rule (the shield up until its blow lands on it, then the sword), at most AWAY_FIGHT_MS. Its
 * words ("; the fight with the shield up, the last resort: ..."), or "" with none at hand.
 */
async function awayLastFight(ctx: ActionContext, dangerous: () => EntityInfo[]): Promise<string> {
  const { bot } = ctx;
  const foe = dangerous().find((e) => e.distance <= 4 && shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile");
  if (!foe || !bot.entities[foe.id]) return "";
  const weapon = chooseWeapon(bot);
  const fought = await fightMeleeWithShield(ctx, foe.id, weapon, AWAY_FIGHT_MS, shieldedPlain, { rimGuard: () => guardTheRim(ctx, { weapon }), holdForBlow: (m) => holdForTheBlow(bot, m), pairWait: pairWaitFor(bot) });
  return `; the fight with the shield up, the last resort: ${foe.name} ${foe.distance} off: ${fought.text}`;
}

/**
 * The flight's end where it goes no further (5r's group flight, moved here in 22e2 so the plain flight ends the same way): `noWay`
 * the words of why; `awayNoWay` the away rule's end (fleeAway.ts: every way on leads toward them) rather than the terrain's.
 * 8g's spawner put out first; with the away rule a pillar first from wither skeletons, no blocks the fight with the shield up;
 * else the walls where it stands (bunker, wallsFirst) and the hold in them, the fight with the shield up where they did not close
 * round it (the away rule's). `dangerous` the flight's mobs. Its words.
 * 22e7 (caveFlight.ts groupHeld): at the away rule's end, where a mob holds a cell of the walls here and no side is open, the
 * shielded fight at hand first (caveStand against each striker at hand, at most CAVE_MOUTH_FIGHTS), then the walls.
 * 22e8 (caveFlight.ts nearFight, fightAgain): the same where none is held but a striker is within WALLS_BEYOND; after the fights
 * with none at hand, the walls' plan and the strikers read again for NOWAY_AGAIN_MS, one back at hand fought again.
 */
async function noWayEnd(ctx: ActionContext, dangerous: () => EntityInfo[], noWay: string, awayNoWay: boolean, words?: string): Promise<string> {
  const { bot } = ctx;
  // 8g (z2e-s8: "a pocket of 228 cells shut in all round" five times in a closed dungeon, the walls by its spawner, the
  // skeletons spawning round them): a spawner near mined before the walls (spawners.ts: 1.9 s with a stone pickaxe); then
  // the walls where a group is still about. Not the torches here: a lighting takes a torch at a time under the arrows
  // (the server test's first "torches" run died in it); that is the tick's, with no group about.
  const job = meansOf(countInventory(bot.inventory.slots)) === "mine" ? putOutWanted(bot, 0, Date.now(), { intoCrowd: true }) : null;
  const putOut = job ? await putOutSpawner(ctx, job.spawner) : "";
  // 22e: the words of the away rule's end ("no way away from them") or the terrain's. toss1: a flight that got nowhere has its own.
  const noWayWords = words ?? (awayNoWay ? "no way away from them" : "no way out through the terrain");
  if (job && dangerous().filter((e) => e.distance < FLIGHT_SAFE).length < 2) return `${noWayWords} (${noWay}): ${putOut}`;
  // 22e (fleeAway.ts, the owner's word): no way away from them: up a pillar first from wither skeletons (every striker of the group
  // one, none within 14k's DEAD_END_PILLAR_CLEAR, no walking shooter in sight: 4 high by the ring rule), else the walls below;
  // no blocks to wall in with: the fight with the shield up, the last resort.
  if (awayNoWay) {
    const strikers = dangerous().filter((e) => shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile");
    if (strikers.length > 0 && strikers.every((e) => DEAD_END_KINDS.has(e.name)) && Math.min(...strikers.map((e) => e.distance)) >= DEAD_END_PILLAR_CLEAR && !shooterSeeing(bot)) {
      const plan = pillarPlanOf(bot, FLEE_DISTANCE);
      const up = plan.ok ? await pillarOutOfReach(ctx, { near: FLEE_DISTANCE }) : null;
      if (up?.up) return `${noWayWords} (${noWay}): up a pillar: ${up.text}`;
    }
    if (carriedWallBlocks(bot) < BUNKER_BLOCKS) return `${noWayWords} (${noWay}): no blocks to wall in with${await awayLastFight(ctx, dangerous)}`;
  }
  // 22e7 (caveFlight.ts groupHeld; 22e5's open point 7, z19c-s3's open cave: the group's flight from three skeletons, "every way on
  // leads toward them" with both zombies at hand, the walls "4 to place, 2 held, cannot close" or "6 to place, 1 held, can close",
  // bunker begun on the held cells, dead in every such rep): where a mob holds a cell of the walls here and no side is open, the
  // shielded fight at hand first (caveStand against each striker at hand, at most CAVE_MOUTH_FIGHTS; the strikers read at hand, not
  // the flight's `dangerous`: from shooters the zombies are no part of it), then the walls below.
  // 22e8 (caveFlight.ts nearFight, fightAgain; 22e7's open point 2 and its review, the same open cave): (1) none held but a plain
  // striker within WALLS_BEYOND where the walls close (22e7's fix's two deaths there: a zombie 0.2 off, in the bot's own cell, "6 to
  // place, 0 held, can close", 6 blows while they went up, dead): the fight first too. (2) After the fights with none at hand (the
  // review's g7fix rep 2: the second zombie swept off at the kill, beyond mobsAtHand's 3, struck 0.75 s later from the east cell of
  // the walls bunker had begun, dead): the walls' plan and the strikers read again for NOWAY_AGAIN_MS with the shield up while a
  // known plain striker is within STAND_NEAR; one back at hand (mobsAtHand, the loop's own read, a held cell's among them): the
  // fight again (CAVE_MOUTH_FIGHTS in all), else the walls. Not WALLS_BEYOND there: in this round's drill a zombie stood 2.9 off
  // for the whole second, the walls began with it 2.5 off, 4 blows, dead (docs/phases/22e8.md, job B fix rep 10).
  const heldWalls = (caveFlightKnobs.groupHeld || caveFlightKnobs.nearFight) && awayNoWay ? wallPlanOf(bot) : null;
  const strikerNear = (): EntityInfo | undefined => mobsAtHand(bot).find((e) => plainStriker(bot, e));
  const fightFirst = (plan: WallPlan, at: EntityInfo | undefined, on = caveFlightKnobs.groupHeld, near = caveFlightKnobs.nearFight): boolean =>
    noWayFightFirst({ awayNoWay, blocks: carriedWallBlocks(bot) >= BUNKER_BLOCKS, strikerAtHand: !!at, strikerAt: at?.distance ?? null, beyond: WALLS_BEYOND, plan }, on, near);
  let heldFought = "";
  const first = strikerNear();
  if (heldWalls && fightFirst(heldWalls, first)) {
    const said = wallsSaid(bot);
    const sides = `${heldWalls.held} side${heldWalls.held === 1 ? "" : "s"}`;
    const why = heldWalls.held > 0 ? `the walls here held on ${sides}` : `a ${first?.name ?? "mob"} ${first?.distance ?? "?"} off at the walls here`;
    const standWords = heldWalls.held > 0 ? "the walls held by a mob: the shielded fight at hand first" : "a mob at the walls: the shielded fight at hand first";
    said(`${why} (${heldWalls.why}): the shielded fight at hand first`);
    const fought: string[] = [];
    // 22e8 (fightAgain): none at hand after a fight: the plan and the strikers read again (noWayWatchAgain), the shield up meanwhile;
    // one back at hand: the fight again.
    const coming = (): EntityInfo | undefined => knownOnly(bot, nearbyEntities(bot, { kind: "hostile", maxDistance: STAND_NEAR })).find((e) => plainStriker(bot, e));
    const readAgain = async (): Promise<EntityInfo | undefined> => {
      if (!noWayWatchAgain({ fought: fought.length, comingAt: coming()?.distance ?? null })) return undefined;
      const from = Date.now();
      let raised = false;
      try {
        while (Date.now() - from < NOWAY_AGAIN_MS && bot.entity && bot.health > 0) {
          const at = strikerNear();
          if (at) {
            const plan = wallPlanOf(bot);
            said(`the walls read again after the fight: ${plan.held > 0 ? `held on ${plan.held}` : "none held"}, a ${at.name} ${at.distance} off at hand (${plan.why}): the shielded fight at hand again`);
            return at;
          }
          const near = coming();
          if (!near) break;
          const entity = bot.entities[near.id];
          if (!guardStep(bot) && shieldInOffHand(bot) && entity?.position) {
            await bot.lookAt(entity.position.offset(0, (entity.height ?? 1.95) * 0.85, 0), true);
            if (!bot.usingHeldItem) {
              bot.activateItem(true);
              raised = true;
            }
          }
          await sleep(ctx, 50);
        }
        const near = coming();
        said(`the walls read again after the fight: none back at hand in ${((Date.now() - from) / 1000).toFixed(1)} s (${near ? `a ${near.name} ${near.distance} off` : "none near"}): the walls`);
        return undefined;
      } finally {
        endGuard(bot);
        if (raised && bot.usingHeldItem) bot.deactivateItem();
      }
    };
    while (fought.length < CAVE_MOUTH_FIGHTS && bot.entity && bot.health > 0) {
      const atHand = strikerNear() ?? (await readAgain());
      if (!atHand) break;
      fought.push(await caveStand(ctx, atHand, standWords));
      said(`no walls with a mob in a cell: ${fought[fought.length - 1]}`);
    }
    heldFought = `${why}: fought at hand with the shield first: ${fought.join("; ") || "none came"}`;
    if (!bot.entity || bot.health <= 0) return `${noWayWords} (${noWay}): ${heldFought}`;
    heldFought += "; ";
  }
  // Walls only now: the terrain leaves no way out (closed behind, lava or a drop on every side).
  // 12y (z11w-s6: walled in on a magma block in a basalt delta, 21 s held there at 0.4 a half second, dead): the walls and
  // the hold in them with the sneak held on magma (magmaSneak.ts); the walls and the hold as before.
  wallsUp.add(bot);
  const sneakOff = holdSneakOnMagma(bot, wallsSaid(bot));
  try {
    // wall3 (wallsBeside.ts): the walls' wait in bunker ends once they stand (the hold below goes on beside the reflexes).
    const walls = `${putOut ? `${putOut}; ` : ""}${heldFought}${carriedWallBlocks(bot) >= BUNKER_BLOCKS ? await bunker(ctx, { wallsFirst: true, heldFight: true, ...(wallDropKnobs.on ? { endWhenShut: true } : {}) }) : "no blocks to wall in with"}`;
    // Held in the walls while the group stands round them (5u's withers-closed: walled in at health 20,
    // the break-off over once the health was back, the next program out of the walls, dead).
    // 11m (z10y-s5: the hold's 60 s up with two wither skeletons at the walls, the next program's walk dug the head wall and
    // one came over it; wallHold.ts): with SHUT_FOR or more that strike at the walls the hold goes on past WALL_HOLD_MS (up
    // to WALL_HOLD_LONG_MS; the next program waits for it, body.ts), and they are fought one at a time through a window at
    // the feet (wallWindow.ts), the head wall over it standing; the window shut again at the hold's end.
    const holdFrom = Date.now();
    const here = bot.entity.position.floored();
    const cell = { x: here.x, y: here.y, z: here.z };
    const win = new WallWindow(bot, cell);
    const solidAt = (c: Vec3Like): boolean => bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "block";
    const heldIn = (): boolean => {
      const f = bot.entity.position.floored();
      return f.x === cell.x && f.y === cell.y && f.z === cell.z && shutRound(solidAt, cell, win.open);
    };
    const limit = (): number => holdLimitMs(WALL_HOLD_MS, strikersAtWalls(bot).length, win.lastAction === null ? null : Date.now() - win.lastAction);
    // wall3 (wallsBeside.ts, wallHold.ts wallDropsAt; the owner's word of 2026-12-11 after tobyclara1 run 13): walls that stand, a
    // side over a drop counted (run 13's west side: its hold ended at once and the next walk dug the north wall), end the flight's
    // reaction: the hold goes on beside the reflexes as long as it went on here, the next program and the chores waiting for it,
    // every reflex answering meanwhile; its own work (the fight inside, the roof and the stair again, the meal, the window) a
    // reaction of its own when due (Reflexes.wallsBesideNow).
    // Not on magma: the hold's sneak there is the flight's (magmaSneak.ts), let go with its end; the old hold keeps it.
    if (wallDropKnobs.on && bot.entity && bot.health > 0 && !onMagmaNow(bot)) {
      const drops = wallPlanOf(bot, here).sides.filter((s) => s.state === "drop").map((s) => [s.dx, s.dz] as const);
      setWallDrops(bot, cell, drops);
      if (shutRoundWithDrops(solidAt, cell, drops, win.open)) {
        const goesOn = (): boolean => dangerous().some((e) => e.distance <= 6) || (wallHoldKnobs.arrive && Date.now() - holdFrom < HOLD_ARRIVE_MS && dangerous().some((e) => e.distance < FLIGHT_SAFE));
        holdWallsBeside(bot, { cell, window: win, from: holdFrom, goesOn, limitMs: limit, dangerous });
        const near = dangerous().filter((e) => e.distance <= 6);
        const round = near.length ? `; ${near.length} round them (${near.slice(0, 3).map((e) => `${e.name} ${e.distance}`).join(", ")})` : "";
        const over = drops.length ? `; ${drops.length === 1 ? "a side" : `${drops.length} sides`} over a drop counted shut` : "";
        return `${noWayWords} (${noWay}): ${walls}${over}${round}; the hold in them goes on beside the reflexes (the next program waits for it)`;
      }
    }
    setWallHoldEnd(bot, holdFrom + (wallHoldKnobs.longHold ? WALL_HOLD_LONG_MS : WALL_HOLD_MS));
    const insideFought: string[] = [];
    // old3b (bruteWalls.ts roofAgain): the roof's tries in the hold.
    let roofTries = 0;
    let roofLast = 0;
    let stairTries = 0;
    let stairLast = 0;
    // 22e: walls that did not close round the bot, one that strikes at hand: the fight with the shield up, the last resort.
    const lastFight = awayNoWay && !(sealedAround(bot) || heldIn()) ? await awayLastFight(ctx, dangerous) : "";
    try {
      // 11m: the group still coming (its nearest within the flight's 14, none at the walls yet) holds it for HOLD_ARRIVE_MS too.
      const round = (): boolean => dangerous().some((e) => e.distance <= 6) || (wallHoldKnobs.arrive && Date.now() - holdFrom < HOLD_ARRIVE_MS && dangerous().some((e) => e.distance < FLIGHT_SAFE));
      while ((sealedAround(bot) || heldIn()) && Date.now() - holdFrom < limit() && round()) {
        // 11m: one that strikes inside the walls (in the cell with the bot, or over a gap) by the shield rule at once.
        // wall1 (wallHold.ts strikerInside): a plain one that strikes at hand too (Dieter's zombie in his cell, 2026-12-10).
        const inside = wallHoldKnobs.inside ? insideStrikerOf(bot, cell) : undefined;
        if (inside && bot.entities[inside.id]) {
          const fought = await fightMeleeWithShield(ctx, inside.id, chooseWeapon(bot), INSIDE_FIGHT_MS);
          if (insideFought.length < 4) insideFought.push(`${inside.name}: ${fought.text}`);
          continue;
        }
        // old3b (bruteWalls.ts roofAgain): the roof put again with a brute about, the bot on its feet under it (bunker's click
        // refused while a blow's knockback held the body in its cell).
        const roof = roofPlanOf(bot, new Vec3(cell.x, cell.y, cell.z));
        if (roof && roofAgain({ brute: dangerous().some((e) => HELD_WALL_KINDS.has(e.name)), fill: roof.state === "fill", onGround: bot.entity.onGround, headTop: bot.entity.position.y + (bot.entity.height ?? 1.8), roofY: roof.y, tries: roofTries, sinceLastMs: Date.now() - roofLast })) {
          roofTries += 1;
          roofLast = Date.now();
          const block = wallBlockFor(bot, roof);
          if (block) {
            try {
              await place(ctx, block, new Vec3(roof.x, roof.y, roof.z), { quickRefusal: true, stayPut: true, noLean: true });
              wallsSaid(bot)(`the roof over the head put in the hold (try ${roofTries})`);
            } catch (error) {
              if (ctx.signal.aborted) throw error;
              wallsSaid(bot)(`the roof over the head not put in the hold (try ${roofTries}): ${(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
            }
            continue;
          }
        }
        // old3b (walls.ts partialWallKnobs, bruteWalls.ts stairAgain; docs/phases/old3b.md 1.5): a stair in a wall's cell, whose
        // open upper quarter let a brute's look and blow in, dug out and filled in the hold, with no brute within STAIR_CLEAR of it.
        const stair = partialWallKnobs.dig && stairTries < STAIR_AGAIN_TRIES ? stairCellOf(bot, new Vec3(cell.x, cell.y, cell.z)) : null;
        if (stair && stairAgain({ brute: dangerous().some((e) => HELD_WALL_KINDS.has(e.name)), clearOf: bruteClearOf(bot, stair), onGround: bot.entity.onGround, tries: stairTries, sinceLastMs: Date.now() - stairLast })) {
          stairTries += 1;
          stairLast = Date.now();
          wallsSaid(bot)(`the stair at (${stair.x}, ${stair.y}, ${stair.z}) to replace in the hold (try ${stairTries}): ${replaceStairText(await replaceStair(ctx, stair))}`);
          continue;
        }
        if (bot.health < RECOVER_TO_HEALTH && bot.food < 20 && !bot.usingHeldItem && chooseFood(bot)) await eat(ctx).catch(() => undefined);
        if (wallHoldKnobs.window && !shooterInSightNear(bot) && (await windowRound(ctx, win, windowMobsOf(bot), passesWindowNear(bot)))) continue;
        await sleep(ctx, win.open ? 200 : 500);
      }
    } finally {
      await endWindow(ctx, win);
      setWallHoldEnd(bot, 0);
    }
    const held = Math.round((Date.now() - holdFrom) / 1000);
    const left = dangerous().filter((e) => e.distance <= 6);
    const names = left.slice(0, 3).map((e) => `${e.name} ${e.distance}`).join(", ");
    // 11m: what stands outside and what to do, in plain words (the guard keeps the walls shut to a walk with SHUT_FOR or more).
    // 12n (the drill on z11k-s1's lake: "no walls could go up where it stood (... water)"; "1 still round the walls
    // (skeleton 3.8): do not dig out while they stand there"): with no walls round the bot, they are only near.
    const outside = left.length === 0
      ? ""
      : !(sealedAround(bot) || heldIn())
        ? `; ${left.length} still near (${names}), no walls round it`
        : wallHoldKnobs.guard && strikersAtWalls(bot).length >= SHUT_FOR
        ? `; ${left.length} still round the walls (${names}): the walls stay shut while ${SHUT_FOR} or more that strike stand at them, no walk digs them out; stay in them (mc.wait 30 s) and look again`
        : `; ${left.length} still round the walls (${names}): do not dig out while they stand there`;
    const windowWords = win.text();
    const insideWords = insideFought.length ? `; inside the walls with it: ${insideFought.join("; ")}` : "";
    return `${noWayWords} (${noWay}): ${walls}${lastFight}${held >= 1 ? `; held in the walls ${held} s` : ""}${insideWords}${windowWords ? `; ${windowWords}` : ""}${outside}`;
  } finally {
    sneakOff();
    wallsUp.delete(bot);
  }
}

/** wall3: a cell is a full block now (the walls' read). */
function solidOf(bot: Bot): (c: Vec3Like) => boolean {
  return (c) => bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "block";
}

/** wall3: a piece of the hold's own work beside the reflexes (wallsBeside.ts), as the flight's hold loop did it (noWayEnd). */
type WallsWork = { kind: "inside"; id: number; name: string } | { kind: "roof"; roof: { x: number; y: number; z: number; state: string } } | { kind: "stair"; stair: Vec3 } | { kind: "meal" } | { kind: "window" };

/**
 * wall3: the piece of the hold's work due now, in the order of the flight's hold loop (noWayEnd: wall1's fight inside, old3b's
 * roof and stair again, the meal under RECOVER_TO_HEALTH, 11m's window), with its words and limit; null: none due.
 */
function wallsWorkDue(bot: Bot, h: HeldWalls): { work: WallsWork; why: string; limitMs: number } | null {
  const at = new Vec3(h.cell.x, h.cell.y, h.cell.z);
  const inside = wallHoldKnobs.inside ? insideStrikerOf(bot, h.cell) : undefined;
  if (inside && bot.entities[inside.id]) return { work: { kind: "inside", id: inside.id, name: inside.name }, why: `a ${inside.name} that strikes inside its walls`, limitMs: INSIDE_FIGHT_MS + 3000 };
  const brute = h.dangerous().some((e) => HELD_WALL_KINDS.has(e.name));
  const roof = roofPlanOf(bot, at);
  if (roof && wallBlockFor(bot, roof) && roofAgain({ brute, fill: roof.state === "fill", onGround: bot.entity.onGround, headTop: bot.entity.position.y + (bot.entity.height ?? 1.8), roofY: roof.y, tries: h.roofTries, sinceLastMs: Date.now() - h.roofLast })) {
    return { work: { kind: "roof", roof }, why: "the roof over the head again, a brute about", limitMs: 6000 };
  }
  const stair = partialWallKnobs.dig && h.stairTries < STAIR_AGAIN_TRIES ? stairCellOf(bot, at) : null;
  if (stair && stairAgain({ brute, clearOf: bruteClearOf(bot, stair), onGround: bot.entity.onGround, tries: h.stairTries, sinceLastMs: Date.now() - h.stairLast })) {
    return { work: { kind: "stair", stair }, why: `the stair at (${stair.x}, ${stair.y}, ${stair.z}) in a wall to replace`, limitMs: PARTIAL_DIG_MS + 6000 };
  }
  if (bot.health < RECOVER_TO_HEALTH && bot.food < 20 && !bot.usingHeldItem && chooseFood(bot)) return { work: { kind: "meal" }, why: `a meal at health ${Math.round(bot.health)}`, limitMs: 8000 };
  if (wallHoldKnobs.window && !shooterInSightNear(bot) && windowDue(bot, h.window, windowMobsOf(bot), passesWindowNear(bot))) {
    return { work: { kind: "window" }, why: h.window.open ? "the window: one at it, or none any more to shut it for" : "the window: one that strikes at a side", limitMs: 20000 };
  }
  return null;
}

/** wall3: the piece of work done: whether it did anything, and its words. */
async function doWallsWork(ctx: ActionContext, h: HeldWalls, work: WallsWork): Promise<{ done: boolean; text: string }> {
  const { bot } = ctx;
  switch (work.kind) {
    case "inside": {
      const fought = await fightMeleeWithShield(ctx, work.id, chooseWeapon(bot), INSIDE_FIGHT_MS);
      if (h.insideFought.length < 4) h.insideFought.push(`${work.name}: ${fought.text}`);
      return { done: true, text: `inside its walls: ${work.name}: ${fought.text}` };
    }
    case "roof": {
      h.roofTries += 1;
      h.roofLast = Date.now();
      const block = wallBlockFor(bot, work.roof);
      if (!block) return { done: false, text: "no block for the roof" };
      try {
        await place(ctx, block, new Vec3(work.roof.x, work.roof.y, work.roof.z), { quickRefusal: true, stayPut: true, noLean: true });
        wallsSaid(bot)(`the roof over the head put in the hold (try ${h.roofTries})`);
        return { done: true, text: `the roof over the head put (try ${h.roofTries})` };
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        const why = (error instanceof Error ? error.message : String(error)).slice(0, 100);
        wallsSaid(bot)(`the roof over the head not put in the hold (try ${h.roofTries}): ${why}`);
        return { done: true, text: `the roof over the head not put (try ${h.roofTries}): ${why}` };
      }
    }
    case "stair": {
      h.stairTries += 1;
      h.stairLast = Date.now();
      const text = replaceStairText(await replaceStair(ctx, work.stair));
      wallsSaid(bot)(`the stair at (${work.stair.x}, ${work.stair.y}, ${work.stair.z}) to replace in the hold (try ${h.stairTries}): ${text}`);
      return { done: true, text };
    }
    case "meal": {
      const ate = await eat(ctx).then((r) => r.ate).catch(() => null);
      if (ate) h.meals += 1;
      return { done: !!ate, text: ate ? `ate ${ate}, hunger bar now ${bot.food}/20` : "no meal" };
    }
    case "window": {
      const wasOpen = h.window.open !== null;
      const hits = h.window.hits;
      const kills = h.window.kills.length;
      await windowRound(ctx, h.window, windowMobsOf(bot), passesWindowNear(bot));
      const shut = wasOpen && h.window.open === null;
      // A round with no hit ("out of reach after 0 hits": the drill's skeleton two cells beyond the window's corner) is no work
      // done: the hold is quiet WORK_QUIET_MS before the next, not a round on the same mob every 3 s.
      return { done: h.window.hits > hits || h.window.kills.length > kills || shut, text: h.window.notes[h.window.notes.length - 1] ?? (shut ? "the window shut" : "the window not opened") };
    }
  }
}

/** wall3: what the hold beside the reflexes came to, said at its end (as the flight's hold said it at its end before). */
function heldWallsEndWords(bot: Bot, h: HeldWalls): string {
  const held = Math.round((Date.now() - h.from) / 1000);
  const left = h.dangerous().filter((e) => e.distance <= 6);
  const names = left.slice(0, 3).map((e) => `${e.name} ${e.distance}`).join(", ");
  const inWalls = standsInHeldWalls(bot, solidOf(bot));
  const why = !inWalls ? "out of its walls or they open" : Date.now() - h.from >= h.limitMs() ? "its time over" : "none near any more";
  const outside = left.length === 0
    ? ""
    : !inWalls
      ? `; ${left.length} still near (${names}), no walls round it`
      : wallHoldKnobs.guard && strikersAtWalls(bot).length >= SHUT_FOR
        ? `; ${left.length} still round the walls (${names}): the walls stay shut while ${SHUT_FOR} or more that strike stand at them, no walk digs them out; stay in them (mc.wait 30 s) and look again`
        : `; ${left.length} still round the walls (${names}): do not dig out while they stand there`;
  const inside = h.insideFought.length ? `; inside the walls with it: ${h.insideFought.join("; ")}` : "";
  const win = h.window.text();
  return `the hold in its walls over after ${held} s (${why})${inside}${win ? `; ${win}` : ""}${outside}`;
}

/**
 * 10m (10d's open point 2: "went 0 blocks back the way it came", 3 of 3 on z10b-s2's stair): a step of the bot's own trail
 * may need blocks to be climbed again. z10b-s2's second stair began under the first's lowest step and dug its floor
 * away: the way down was a drop of 3, the way back up a column with nothing to step on; by the flight's rules (no blocks
 * placed, no towers) the retreat's leg had no way at all and ended where it began, and the open flight took the cave. A
 * player jumps and puts the blocks under him and steps on. So the retreat's leg along the trail (retreat's `along`): the
 * flight's rules, but the plugin may tower and place up to this many blocks on one plan (the drop of 3 climbed again:
 * offline on the place, the plugin's plan up the stair is the tower of 3 at its cut and the first stair on; with 2 it has
 * none, its jump-up's step onto a placed block being no floor for the next jump in its plan), no digging. A drop of more
 * (7z's room entered by a drop of 6, towered under the blows) stays without a way, as before.
 */
export const TRAIL_STEP_BLOCKS = 3;

/** The retreat's leg's walking rules along the trail (10m): flightMovements, and towers and up to TRAIL_STEP_BLOCKS of the usual scaffold placed on a plan. A copy. */
export function trailStepMovements(usual: Movements): Movements {
  const m = flightMovements(usual) as Movements & { scafoldingBlocks: number[]; countScaffoldingItems(): number };
  m.allow1by1towers = true;
  m.scafoldingBlocks = [...((usual as unknown as { scafoldingBlocks?: number[] }).scafoldingBlocks ?? [])];
  const count = Object.getPrototypeOf(m).countScaffoldingItems as (this: Movements) => number;
  m.countScaffoldingItems = function (this: Movements): number {
    return Math.min(TRAIL_STEP_BLOCKS, count.call(this));
  };
  return m;
}

type CellLookup = (x: number, y: number, z: number) => { name: string; boundingBox: string } | null | undefined;
/** Not stood in or walked through on a flight. */
const FLIGHT_HAZARDS = new Set(["lava", "fire", "soul_fire", "powder_snow", "sweet_berry_bush", "cobweb"]);
/** Not stood on. */
const FLIGHT_BAD_FLOORS = new Set(["magma_block", "campfire", "soul_campfire", "lava"]);
/** 6e: water, and what grows in it: no dry land. */
const WET = new Set(["water", "bubble_column", "seagrass", "tall_seagrass", "kelp", "kelp_plant"]);

/**
 * The cells a bot could walk or drop to from `feet` (5r, pure for the tests): a breadth-first search
 * over standable cells (a solid floor that is not magma, feet and head free of lava, fire and blocks),
 * a step up of 1 with head room, drops of up to 3; mobs are no obstacle. Each with its steps from the
 * feet. At most `maxNodes`, within `maxRadius` across; `enclosed` when it found them all within both.
 */
export function reachableCells(lookup: CellLookup, feet: { x: number; y: number; z: number }, maxNodes = 2500, maxRadius = FLIGHT_SEARCH_RADIUS, options: { dry?: boolean; sight?: (x: number, y: number, z: number) => number; pass?: (x: number, y: number, z: number) => boolean } = {}): Array<{ x: number; y: number; z: number; steps: number; hot?: boolean; approach?: number }> & { enclosed: boolean; moves?: ReadonlyMap<string, string[]> } {
  // 6e, `dry`: no water at the feet or the head either, so the cells are dry land (the open flight's:
  // the n0 respawn loop stood in a lake two deep beside the zombie, 15 times).
  const open = (x: number, y: number, z: number): boolean => {
    const b = lookup(x, y, z);
    return !!b && b.boundingBox === "empty" && !FLIGHT_HAZARDS.has(b.name) && !(options.dry && WET.has(b.name));
  };
  // Magma and campfires burn but hold the bot: walked over on the way, never a refuge (pickRefuge).
  const standable = (x: number, y: number, z: number): boolean => {
    const f = lookup(x, y - 1, z);
    return !!f && f.boundingBox === "block" && f.name !== "lava" && open(x, y, z) && open(x, y + 1, z);
  };
  const seen = new Set<string>();
  type Cell = { x: number; y: number; z: number; steps: number; hot?: boolean; approach?: number };
  // 9e, `sight`: each cell's `approach`, over the ways there the best of the least of it on the way (a witch's sight: the
  // nearest the way that keeps farthest from one that sees it comes to it; witchWays.ts pickWitchRefuge). The moves are
  // noted in the search and weighed after it (witchApproach).
  const sight = options.sight;
  const moves = sight ? new Map<string, string[]>() : null;
  const out: Cell[] = [];
  const queue: Cell[] = [{ x: feet.x, y: feet.y, z: feet.z, steps: 0 }];
  seen.add(`${feet.x},${feet.y},${feet.z}`);
  let edge = false;
  while (queue.length > 0 && out.length < maxNodes) {
    const c = queue.shift()!;
    out.push(c);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx;
      const nz = c.z + dz;
      if (Math.abs(nx - feet.x) > maxRadius || Math.abs(nz - feet.z) > maxRadius) {
        edge = true;
        continue;
      }
      let ny: number | null = null;
      if (standable(nx, c.y, nz)) ny = c.y;
      else if (open(c.x, c.y + 2, c.z) && standable(nx, c.y + 1, nz)) ny = c.y + 1;
      else if (open(nx, c.y, nz) && open(nx, c.y + 1, nz)) {
        for (let k = 1; k <= 3; k++) {
          if (standable(nx, c.y - k, nz)) {
            ny = c.y - k;
            break;
          }
          if (!open(nx, c.y - k, nz)) break;
        }
      }
      if (ny === null) continue;
      // 17e (caveFlight.ts): a cell the search may not pass (the cave lock's: an open cave's) is no way on.
      if (options.pass && !options.pass(nx, ny, nz)) continue;
      const key = `${nx},${ny},${nz}`;
      if (moves) {
        const from = `${c.x},${c.y},${c.z}`;
        const list = moves.get(from);
        if (list) list.push(key);
        else moves.set(from, [key]);
      }
      if (seen.has(key)) continue;
      seen.add(key);
      const floor = lookup(nx, ny - 1, nz)?.name ?? "";
      queue.push({ x: nx, y: ny, z: nz, steps: c.steps + 1, ...(FLIGHT_BAD_FLOORS.has(floor) ? { hot: true } : {}) });
    }
  }
  if (sight && moves) witchApproach(out, feet, moves, sight);
  // 10r: the moves found, with `sight` (witchWays.ts witchRoomReader reads them: a refuge with a way on from it), not
  // enumerable (the cells' arrays compare as they did).
  if (moves) Object.defineProperty(out, "moves", { value: moves, enumerable: false });
  // Enclosed: every cell walkable from the feet found, none at the search's edge nor past its count.
  return Object.assign(out, { enclosed: !edge && out.length < maxNodes && queue.length === 0 });
}

/**
 * 9e: each found cell's `approach` (reachableCells' `sight`): over the moves the search found, the way to it whose
 * least sight is greatest (a widest-path search from the feet, the cells by their best least sight first), that least.
 */
function witchApproach(cells: Array<{ x: number; y: number; z: number; approach?: number }>, feet: { x: number; y: number; z: number }, moves: ReadonlyMap<string, string[]>, sight: (x: number, y: number, z: number) => number): void {
  const byKey = new Map<string, { x: number; y: number; z: number; approach?: number }>(cells.map((c) => [`${c.x},${c.y},${c.z}`, c]));
  const best = new Map<string, number>();
  const startKey = `${feet.x},${feet.y},${feet.z}`;
  const own = (key: string): number => {
    const c = byKey.get(key)!;
    return sight(c.x, c.y, c.z);
  };
  // A max-heap of [least sight on the way, cell].
  const heap: Array<[number, string]> = [];
  const push = (item: [number, string]): void => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up][0] >= heap[i][0]) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = (): [number, string] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] > heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] > heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  if (!byKey.has(startKey)) return;
  best.set(startKey, own(startKey));
  push([best.get(startKey)!, startKey]);
  const done = new Set<string>();
  while (heap.length > 0) {
    const [value, key] = pop();
    if (done.has(key)) continue;
    done.add(key);
    byKey.get(key)!.approach = value;
    for (const next of moves.get(key) ?? []) {
      if (done.has(next) || !byKey.has(next)) continue;
      const v = Math.min(value, own(next));
      if (v > (best.get(next) ?? -Infinity)) {
        best.set(next, v);
        push([v, next]);
      }
    }
  }
}

/** How far across the flight's search looks: a corridor shut at both ends this long is still seen as shut (5u's withers-closed: 33 long). */
export const FLIGHT_SEARCH_RADIUS = 48;
/** A flight's end is at least this far across from where it starts; none that far: no way out (5r). */
export const FLIGHT_MIN_AWAY = 8;
/**
 * An enclosed pocket of fewer cells than this is no way out either, however long: a corridor shut at
 * both ends (5u's withers-closed drill: the flight ran 24 blocks to its far end and back through the
 * five, and died) or a closed room (5r).
 */
export const FLIGHT_POCKET = 300;

/**
 * Where a flight's leg goes (5r, pure): of the cells it can reach, at least 8 across from the start,
 * the one safest soonest: farthest from the nearest of the group (up to 16, safe enough), less a
 * quarter for each step it takes to get there (so through or past them when that is the short way). Null: none
 * that far, the terrain leaves no way out.
 * 10m (zombieWave.ts, 10d's open point 2): with `ownWay` (out of full gear below ground), while one of the candidates is
 * on the bot's own way (its trail's cells) and no open cave's, the open cave's candidates are passed over: the best of
 * the rest.
 * 14j (deadEnd.ts deadEndAheadReader, z13v-s6): with `deadEnd` (the flight from wither skeletons), while the best lies in a
 * dead end ahead the best of the candidates with a way on (in the same order); none such, the best as ever.
 * 22e (fleeAway.ts, the owner's word of 2026-12-07, replacing 5r's "through or past them"): the group's flight gives it only the
 * cells reached by ways that lead toward no known hostile (fleeGroup's away search), so its pick never goes through or past them.
 */
export function pickRefuge(cells: ReadonlyArray<{ x: number; y: number; z: number; steps: number; hot?: boolean }>, start: { x: number; z: number }, group: ReadonlyArray<{ position: { x: number; z: number } }>, ruledOut: ReadonlySet<string> = new Set(), onFrom?: { x: number; z: number }, ownWay?: OwnWay, deadEnd?: (c: { x: number; y: number; z: number }) => boolean, upFrom?: number): { x: number; y: number; z: number; steps: number; safety: number } | null {
  let best: { x: number; y: number; z: number; steps: number; safety: number } | null = null;
  let bestScore = -Infinity;
  const scored: Array<{ c: { x: number; y: number; z: number; steps: number; safety: number }; score: number }> = [];
  // After the first leg: on, away from where the flight began, not back past the group (5u's drill:
  // legs of 24, 10, 12, 10 blocks to and fro through the five, "within 0.2 of them").
  const gone = onFrom ? Math.hypot(start.x - onFrom.x, start.z - onFrom.z) : 0;
  for (const c of cells) {
    if (c.hot || Math.hypot(c.x + 0.5 - start.x, c.z + 0.5 - start.z) < FLIGHT_MIN_AWAY || ruledOut.has(`${c.x},${c.y},${c.z}`)) continue;
    if (onFrom && Math.hypot(c.x + 0.5 - onFrom.x, c.z + 0.5 - onFrom.z) < gone + 4) continue;
    // 19c (caveFlight.ts, the owner's word: out of a cave "always up if at all possible, never down"): `upFrom`, the feet's y
    // under the cave lock: no refuge lower, the higher first (CAVE_UP_SCORE a block up).
    if (upFrom !== undefined && c.y < upFrom) continue;
    const safety = group.length ? Math.min(...group.map((e) => Math.hypot(c.x + 0.5 - e.position.x, c.z + 0.5 - e.position.z))) : 99;
    // Safe enough at 16 (past the flight's 14): farther counts no more, so the nearer refuge wins.
    const score = Math.min(safety, FLIGHT_SAFE + 2) - c.steps / 4 + (upFrom !== undefined ? (c.y - upFrom) * CAVE_UP_SCORE : 0);
    if (ownWay || deadEnd) scored.push({ c: { ...c, safety }, score });
    if (score > bestScore) {
      bestScore = score;
      best = { ...c, safety };
    }
  }
  if (deadEnd && best && deadEnd(best)) {
    // The candidates in the same order (a stable sort: the first of equals, as above), the first with a way on.
    scored.sort((a, b) => b.score - a.score);
    return scored.find((k) => !deadEnd(k.c))?.c ?? best;
  }
  if (!ownWay || !best || !scored.some((k) => ownWay.own(k.c) && !ownWay.cave(k.c))) return best;
  // The best that is no open cave's (a stable sort: the first of equals, as above).
  scored.sort((a, b) => b.score - a.score);
  return scored.find((k) => !ownWay.cave(k.c))?.c ?? best;
}

/**
 * 8v: the cells beside the bot on both sides of its heading take a side step (pure but for the reads): free at the feet and
 * the head (no fluid, no fire), a floor under them or one more block down, no lava there. The zigzag's check.
 */
function sidesFloor(bot: Bot): boolean {
  const feet = bot.entity.position.floored();
  const yaw = bot.entity.yaw;
  const sx = Math.round(Math.cos(yaw));
  const sz = Math.round(-Math.sin(yaw));
  if (sx === 0 && sz === 0) return false;
  const free = (b: { name: string; boundingBox: string } | null): boolean => !!b && b.boundingBox === "empty" && !/water|lava|fire/.test(b.name);
  const floor = (b: { name: string; boundingBox: string } | null): boolean => !!b && b.boundingBox === "block" && !/magma/.test(b.name);
  for (const side of [1, -1]) {
    const c = feet.offset(sx * side, 0, sz * side);
    if (!free(bot.blockAt(c)) || !free(bot.blockAt(c.offset(0, 1, 0)))) return false;
    const under = bot.blockAt(c.offset(0, -1, 0));
    if (!floor(under) && !(free(under) && floor(bot.blockAt(c.offset(0, -2, 0))))) return false;
  }
  return true;
}

/**
 * The flight from a dangerous group (5r): legs to the cell safest soonest of those the bot can walk to
 * (reachableCells, pickRefuge: open ground, back the way it came, through or past the mobs when that is
 * the short way), sprinting, no digging or placing, the shield down, nothing holding it (the reflexes
 * that would wait while it acts); until no dangerous mob is within 14 or 20 s are up. Walled in only
 * when no cell 8 across can be reached (the terrain: closed behind, lava or a drop on every side), with
 * blocks carried. Then afterFlight: the bow at one that comes on, a meal.
 * 10m, the owner's word (zombieWave.ts), `wave`: from a wave of zombies out of full gear below ground, back the way it
 * came first (retreat along the trail, `pressed`: its legs along the trail from the first), 7c's seal behind it against
 * the zombies too, and the legs' refuges in an open cave passed over while the own way offers one (pickRefuge ownWay).
 * 22e (fleeAway.ts, the owner's word of 2026-12-07: never toward the danger, always away; where it goes no further, the walls, a
 * pillar, the fight as the last resort): with `fleeAwayKnobs.on` no leg, step or new plan toward or through a known hostile
 * (the away search, the walk's shut cells, the way ahead watched), and no way away is the walls, a pillar or the shield's fight.
 */
/** 12y: the group's flight for the server tests (magmaWalls12y.itest.ts), as the flee_group reaction runs it. */
export function fleeGroupForTests(ctx: ActionContext, opts: { plain?: boolean } = {}): Promise<string> {
  return fleeGroup(ctx, opts);
}

/**
 * 13u (deadEnd.ts, z13a-s1): the dead end the flight from `group` runs into (deadEndBehind), when every one of them is of
 * DEAD_END_KINDS, no shooter sees the bot and the walls' blocks are carried; its far end where the walls can close; else null.
 * 20a (flightWay.ts deadEndKind, z20e-s6): in a cave the mobs that strike only at hand too; read for them (`plain`), its far end
 * where the walls close (14k's pillar is the wither skeletons').
 * 20a2 (flightWay.ts deadEndSeenKnobs.seen, the owner's word): a walking shooter in sight keeps it off no more, and the walking
 * shooters are none of the group it splits on (deadEndStrikers); with one in sight (`seen`) its far end is the walls' (no pillar
 * in a shooter's sight, 5l).
 */
function deadEndOfFlight(bot: Bot, lookup: CellLookup, readGroup: EntityInfo[]): (DeadEnd & { plain: boolean; seen?: string }) | null {
  const kindOf = { overworld: normalizeDimension(bot.game?.dimension) === "overworld", below: undergroundAt(bot) };
  const group = deadEndStrikers(readGroup);
  if (!deadEndKnobs.walls || group.length === 0 || !group.every((e) => deadEndKind(e.name, { ...kindOf, plain: plainStriker(bot, e) })) || shooterSeeing(bot, shooterBarsDeadEnd) || carriedWallBlocks(bot) < BUNKER_BLOCKS) return null;
  const plain = !group.every((e) => DEAD_END_KINDS.has(e.name));
  // 20a2: a walking shooter that sees the bot now (the others kept the read off above).
  const seen = shooterSeeing(bot);
  const here = bot.entity.position;
  const feet = here.floored();
  const members = group.map((e) => ({ x: e.position.x, y: e.position.y, z: e.position.z }));
  const wallsClose = (c: { x: number; y: number; z: number }): boolean => planWalls(lookup, c, [], (name) => REPLACEABLE.has(name), (name) => WALL_PLANTS.has(name)).canClose;
  // 14k (pillarUp.ts pillarKnobs.deadEnd, on: the owner's decision of 2026-11-30): its far end where a pillar by the ring goes up (no
  // ceiling to dig), as 13u's first answer had it; off, where 13u's walls close.
  const mobs = group.map((e) => ({ name: e.name, height: bot.entities[e.id]?.height ?? 2.4 }));
  const pillarGoes = (c: { x: number; y: number; z: number }): boolean => planPillar(lookup, c, mobs, { carried: carriedWallBlocks(bot), digMs: () => null }).ok;
  // 14k (pillarUp.ts DEAD_END_PILLAR_CLEAR, witherPair10p's gate): the pillar where it is up before they come, nearer the walls.
  const end = deadEndBehind(lookup, { x: here.x, y: here.y, z: here.z }, { x: feet.x, y: feet.y, z: feet.z }, members, reachableCells, !plain && !seen && deadEndPillarWanted(pillarKnobs.deadEnd) ? deadEndCellOk(members, pillarGoes, wallsClose) : wallsClose);
  if (!end) return null;
  // 10m4 (flightWay.ts deadEndHeld, the owner's 169; 10m2's 4.2 at 9u's start: "a dead end of 1 cells behind the bot, the 3 between
  // it and the way on", walled in where it stood with zombies in three of the cells, 16 to 19 s of blows): a far end at hand of
  // them, its walls with more than one side to fill, is the walls among them; the way on is through them (the pick as before).
  // 7j2 (flightWay.ts deadEndHeldSeenKnobs, docs/phases/7j2.md; 7z's room: "a dead end of 6 cells ..., a skeleton in sight, at
  // its far end (7645, 150, 7919), 3.3 from them", the tunnel's mouth, the walls among them or closed with them at the walls):
  // with a walking shooter in sight at the read, within DEAD_END_HELD_SEEN_CLEAR.
  if (plain && (deadEndHeldKnobs.held || deadEndHeldSeenKnobs.seen)) {
    const atEnd = planWalls(lookup, end.end, [], (name) => REPLACEABLE.has(name), (name) => WALL_PLANTS.has(name));
    const open = atEnd.sides.filter((s) => s.state === "fill").length;
    if (deadEndHeld({ plain, clear: end.end.clear, open, seen: !!seen })) {
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_dead_end_held", { ...end, plain, open, walls: atEnd.why, ...(seen ? { seen: seen.name } : {}) });
      return null;
    }
  }
  return { ...end, plain, ...(seen ? { seen: seen.name } : {}) };
}

/** 20a2: the dead end's words with the walking shooter that saw the bot at the read ("..., a skeleton in sight"). */
function deadEndWords(deadEnd: DeadEnd & { seen?: string }): string {
  return deadEnd.seen ? `${deadEnd.why}, a ${deadEnd.seen} in sight` : deadEnd.why;
}

/**
 * 22e4 (healFirst.ts spiderEndFirst): 20a's dead end the low-health flight's first pick reads now, as fleeToRefuge reads it: in the
 * overworld below ground, no warden and no witch weighed among those it runs from (its pick is theirs then), the hostiles within
 * its window still near, split as deadEndGroup has them (deadEndOfFlight); its far end on a way away from them all (22e2's away
 * cells, fleeAwayKnobs.plain, its 1.5 about the feet). Else null. 17e's cave lock is the flight's own (caveLockOf on its context):
 * a far end it bars is the flight's held answers then (heldOutOfCave), as in the branch's flight.
 */
function deadEndAtHand(bot: Bot): ReturnType<typeof deadEndOfFlight> {
  if (!flightWayKnobs.deadEnd || !bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld" || !undergroundAt(bot)) return null;
  const near = nearbyEntities(bot, { kind: "hostile", maxDistance: flightWindow(bot, SAFE_DISTANCE) }).filter((e) => !LEFT_TO_THE_PROGRAM.has(e.name) && !NIGHT_FLYERS.has(e.name) && stillNear(bot, e, SAFE_DISTANCE));
  if (near.length === 0 || wardensWeighed(bot, near).length > 0 || (witchWaysKnobs.round && witchesWeighed(bot).length > 0)) return null;
  const lookup = cellLookupOf(bot);
  const end = deadEndOfFlight(bot, lookup, deadEndGroup(near, (n) => WALKING_SHOOTERS.has(n), (e) => inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position)));
  if (!end || !fleeAwayKnobs.plain) return end;
  const mobs = awayMobsOf(bot);
  if (mobs.length === 0) return end;
  const from = bot.entity.position.clone();
  const feet = from.floored();
  const barred = awayBar(from, mobs);
  const cells = reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, 2500, FLIGHT_SEARCH_RADIUS, { dry: true, pass: (x, y, z) => !barred(x, y, z) });
  const at = end.end;
  const away = cells.some((c) => c.x === at.x && c.y === at.y && c.z === at.z) || Math.hypot(at.x + 0.5 - from.x, at.z + 0.5 - from.z) <= 1.5;
  return away ? end : null;
}

/**
 * 20a2 (flightWay.ts deadEndShieldStop): on the leg to the dead end's far end, the shot that comes now (a bow drawn at the bot, an
 * arrow on its way: shield.ts shotComing, no blaze's burst, from a mob the bot knows of) when the stop is wanted (a shield in the
 * off hand, no mob that strikes within DEAD_END_SHIELD_CLEAR, the flight's stops under DEAD_END_SHIELD_MS); else null.
 */
function deadEndShot(bot: Bot, usedMs: number): Entity | null {
  if (!shieldInOffHand(bot) || bot.usingHeldItem) return null;
  const shot = shotComing(bot, false, (e) => mobKnown(bot, e));
  if (!shot) return null;
  const strikers = nearbyEntities(bot, { kind: "hostile", maxDistance: 16 }).filter((e) => !NO_MELEE.has(e.name) && shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile");
  const striker = strikers.length ? Math.min(...strikers.map((e) => e.distance)) : Infinity;
  return deadEndShieldStop({ toEnd: true, shot: true, striker, usedMs }) ? shot : null;
}

/**
 * 20a2: the stop for the shield on the leg to the dead end's far end: the walk held, the shield up facing the shot (the bow
 * drawn, then its arrow) till none has come for 200 ms, at most DEAD_END_SHIELD_STOP_MS; the shield down after. Its time.
 */
async function shieldStopOnTheLeg(ctx: ActionContext): Promise<number> {
  const { bot } = ctx;
  const t = Date.now();
  stopNavigation(bot);
  for (const control of ["forward", "back", "left", "right", "sprint", "jump"] as const) bot.setControlState(control, false);
  try {
    let quiet = 0;
    while (Date.now() - t < DEAD_END_SHIELD_STOP_MS) {
      const shot = shieldInOffHand(bot) ? shotComing(bot, false, (e) => mobKnown(bot, e)) : null;
      if (shot) {
        quiet = 0;
        await bot.lookAt(isProjectile(shot) ? shot.position : shot.position.offset(0, (shot.height ?? 1.8) * 0.85, 0), true);
        if (!bot.usingHeldItem) bot.activateItem(true);
      } else if ((quiet ||= Date.now()) && Date.now() - quiet >= 200) break;
      await sleep(ctx, 50);
    }
  } finally {
    if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
  }
  return Date.now() - t;
}

type AheadReader = ReturnType<typeof deadEndAheadReader>;
/**
 * 14j (deadEnd.ts deadEndAheadReader, z13v-s6): the read of the dead ends ahead for one pick of the flight from `group`, when
 * every one of them is of DEAD_END_KINDS (13u's kinds; no walls in it, so no blocks or shooters asked); else undefined.
 */
function deadEndAheadOf(lookup: CellLookup, here: Vec3Like, group: EntityInfo[]): AheadReader | undefined {
  if (!deadEndAheadKnobs.refuge || group.length === 0 || !group.every((e) => DEAD_END_KINDS.has(e.name))) return undefined;
  return deadEndAheadReader(lookup, { x: here.x, z: here.z }, reachableCells, FLIGHT_POCKET);
}

/**
 * 13u (deadEnd.ts climbFloorBeside, z13a-s1's bridge): a wither skeleton about and a floor one over the feet beside the walls
 * round `feet` (a rim's top): it climbs onto a two-high wall from there and down into the cell; the roof keeps it out.
 */
function climbersAbout(bot: Bot, feet: Vec3): boolean {
  return deadEndKnobs.roof && nearbyEntities(bot, { kind: "hostile", maxDistance: ROOF_CLIMBERS_WITHIN }).some((e) => DEAD_END_KINDS.has(e.name)) && climbFloorBeside(cellLookupOf(bot), { x: feet.x, y: feet.y, z: feet.z }) !== null;
}
/** 13u: a wither skeleton this near makes a rim beside the walls a way into them. */
const ROOF_CLIMBERS_WITHIN = 16;

async function fleeGroup(ctx: ActionContext, opts: { plain?: boolean; zigzag?: boolean; afterSkeletons?: boolean; weave?: boolean; wave?: { trail: TrailPoint[] | null; rewind: (kept: TrailPoint[]) => void }; digIn?: (ctx: ActionContext, hits: number) => Promise<string>; digInStill?: (ctx: ActionContext, hits: number) => Promise<string>; digInAtEnd?: (ctx: ActionContext, hits: number) => Promise<string> } = {}): Promise<string> {
  const { bot } = ctx;
  const start = bot.entity.position.clone();
  const t0 = Date.now();
  // 6p: with the night's care (caution.ts) the plain ones are of the group too: a crowd of zombies is run from as a group.
  // 6x: bare too (the shooters lead then, and the plain ones with them weigh as much). 7z: a crowd at hand (`plain`) too.
  const plainToo = !!opts.plain || cautionOf(bot).plainStrikes || cautionOf(bot).bareShooters;
  // 8i: a witch with them too (its potions go through armour; witch.ts).
  const dangerous = (): EntityInfo[] =>
    nearbyEntities(bot, { kind: "hostile", maxDistance: FLEE_DISTANCE + 4 }).filter((e) => !NO_MELEE.has(e.name) && !LEFT_TO_THE_PROGRAM.has(e.name) && (plainToo || e.name === "witch" || heavy(e.name, cubeSize(bot.entities[e.id])) || shieldKind((bot.entities[e.id] ?? e) as never) !== "plain"));
  // 14p (perchHold.ts, z14f-s6: the flight began on the top of a pillar of 2 out of three hoglins' reach, its leg dropped the bot
  // onto the one-wide bridge into them, the third blow threw it into the lava): up a pillar out of their reach already, every one
  // of the group of the kinds a pillar keeps off, held there by 7h's hold (pillarOutOfReach: its blows at their heads, a meal,
  // the shield up), not the legs down among them; not where a mob's blow landed on it in the last 3 s (out of their reach after
  // all). Read from the block the bot stands on (on its edge, the feet's cell over the open air: onto its middle first, as a
  // walk's first step puts it, nav.ts ontoItsBlock). Where the hold does not take, the flight.
  if (perchHoldKnobs.group && !opts.wave) {
    const group = dangerous();
    const struck = recentHits(bot, PERCH_STRUCK_MS).some((hit) => isMob(bot, hit.id));
    let perch = holdOnPerch({ ok: true, blocks: 0 }, group, { struck }) ? pillarPlanOf(bot, FLEE_DISTANCE) : null;
    if (perch && !perch.ok && /nothing under the feet/.test(perch.why)) {
      const onto = ontoItsBlock(bot);
      if (onto) {
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("onto_its_block", onto);
        perch = pillarPlanOf(bot, FLEE_DISTANCE);
      }
    }
    if (perch && holdOnPerch(perch, group, { struck })) {
      const held = await pillarOutOfReach(ctx, { near: FLEE_DISTANCE });
      if (held.up) return `on a pillar out of their reach (${group.length} of the kinds a pillar keeps off), not down among them: ${held.text}`;
    }
  }
  // 14u (witherThree.ts `pillar`, the owner's word of 2026-11-30: "if possible build up 4 blocks and then fight them"): from
  // more than a pair of wither skeletons alone (14o's group, less the walking shooters out of sight), up a pillar by the ring rule
  // (4 high against them, 14k) and 7h's hold on top, wherever the flight stands with none of them within 14k's
  // DEAD_END_PILLAR_CLEAR (the pillar up before they come: begun with one at hand, its blows put the bot off it); read at the
  // flight's start and at each leg's end; where the plan says no or the climb does not get up, the flight goes on.
  const threeGroup = deadEndGroup(dangerous(), (n) => WALKING_SHOOTERS.has(n), (e) => inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position));
  const threeUp = witherThreePillars(threeGroup, { wave: !!opts.wave });
  let threePillar = "";
  const pillarFromThree = async (): Promise<boolean> => {
    if (!threeUp) return false;
    const near = dangerous().filter((e) => DEAD_END_KINDS.has(e.name));
    const clear = near.length ? Math.min(...near.map((e) => e.distance)) : Infinity;
    if (clear < DEAD_END_PILLAR_CLEAR) return false;
    const plan = pillarPlanOf(bot, FLEE_DISTANCE);
    const up = plan.ok ? await pillarOutOfReach(ctx, { near: FLEE_DISTANCE }) : null;
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("wither_three", { arm: "pillar", clear, plan: plan.why, up: up?.up ?? false, text: up?.text ?? "" });
    if (up?.up) threePillar = `up a pillar from ${threeGroup.length} wither skeletons ${clear} off: ${up.text}`;
    return !!up?.up;
  };
  // 6x: a walking shooter that still sees the bot within its reach keeps the flight going past FLIGHT_SAFE (a skeleton
  // shoots from 16): a flight that ends at 15 in its sight is none.
  const stillShooting = (e: EntityInfo): boolean => WALKING_SHOOTERS.has(e.name) && e.distance <= DANGER_SHOOTERS_NEAR && inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position);
  // The shield down: raised, the bot walks at a sneak's pace. In the off hand though, for after.
  endGuard(bot);
  if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
  void readyShield(bot).catch(() => false);
  // How near the bot came to one of them on its way (through or past them, or not).
  let closest = Infinity;
  const watch = setInterval(() => {
    for (const e of dangerous()) closest = Math.min(closest, e.distance);
  }, 200);
  const usual = bot.pathfinder.movements;
  bot.pathfinder.setMovements(flightMovements(usual));
  const lookup: CellLookup = (x, y, z) => {
    const id = bot.world.getBlockStateId(new Vec3(x, y, z));
    return id === undefined || id === null ? null : (bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined);
  };
  // 7c (z1n-s6: shot from below in its own stair, 16 up it): from walking shooters, a block into the one-wide passage
  // behind the bot as it passes (its stair, a tunnel) where that cuts their way and their line to it (sealBehind.ts),
  // with blocks carried, a moment's stop; those shut off behind it are no part of the group then. 7j: the watch is
  // sealBehind.ts's SealWatch, shared with the plain flight's legs.
  const mobEyes = (e: EntityInfo): Vec3 => new Vec3(e.position.x, e.position.y + 1, e.position.z);
  // 14o (deadEnd.ts deadEndGroup, z14e-s5): 13u's and 14j's reads on the group less the walking shooters out of the bot's sight.
  const witherReadGroup = (g: EntityInfo[]): EntityInfo[] => deadEndGroup(g, (n) => WALKING_SHOOTERS.has(n), (e) => inSightOf(bot, mobEyes(e), bot.entity.position));
  const cellMap = (cells: ReadonlyArray<{ x: number; y: number; z: number }>) => new Map(cells.map((c) => [`${c.x},${c.y},${c.z}`, c] as const));
  const shutOff = (e: EntityInfo, reach: ReadonlyMap<string, { x: number; y: number; z: number }>): boolean => !cellOf(reach, e.position) && !inSightOf(bot, mobEyes(e), bot.entity.position);
  // 10m, the owner's word ("and seals the way"): from a wave of zombies, 7c's seal behind the bot is put in against them too.
  const seal = flightSeal(bot, dangerous, opts.wave ? WAVE_KINDS : undefined);
  // 10m: from a wave (out of full gear below ground) the refuges in an open cave passed over while the own way offers one.
  const ownWay = opts.wave?.trail ? ownWayOf(lookup, opts.wave.trail) : undefined;
  let back = "";
  // 7s: a leg that stands still with a mob at hand is cut, its refuge ruled out (flightStall.ts).
  const stall = new StallWatch(bot).start();
  let resume: { x: number; y: number; z: number } | null = null;
  let legs = 0;
  let noWay = "";
  let farthest = 0;
  const legLog: string[] = [];
  // toss1 (flightNowhere.ts): the legs that got the flight nowhere (no way there, stood still, struck at hand).
  let nowhereLegs = 0;
  const ruledOut = new Set<string>();
  const witchMeals: string[] = [];
  // 13u (deadEnd.ts, z13a-s1): the dead end behind the bot from wither skeletons, read once at the flight's first pick; its far
  // end the refuge, the walls there; done once the leg there ended elsewhere.
  let deadEnd: ReturnType<typeof deadEndOfFlight> = null;
  let deadEndRead = false;
  // 20a: the dead ends read again in a cave (at most 2).
  let caveDeadEnds = 0;
  let deadEndDone = false;
  // 14k (pillarKnobs.deadEnd): what the pillar at its far end came to.
  let deadEndPillar = "";
  // 10p (witherPair.ts stallShield): the stalls met by the shield rule, what each came to.
  const stallShields: string[] = [];
  // 12r (flightStriker.ts, z11n-s5): the strikers at hand met by the shield rule in the flight, what each came to.
  const strikesMet: string[] = [];
  const strikerNow = (): Entity | null => {
    const s = strikerAtHand(bot);
    return s && strikerToMeet({ id: s.id, name: s.name, kind: shieldKind(s as never) }, shieldInOffHand(bot), strikesMet.length) ? s : null;
  };
  // 20a (flightWay.ts flightDigWanted, the owner's word): hit on the way (19c's count since the flight began) with a mob that strikes
  // at hand, in the overworld below ground (undergroundAt): the leg cut, into the wall at once (opts.digIn: 19c's dig-in, else the walls where they
  // close); once in a flight. z20e-s6: the group's flight to the crawl's dead end and back through the zombies, 7 blows in 7 s.
  let digHit = 0;
  let digTried = false;
  let dugIn = "";
  const hitOnTheWay = (): number => (!opts.digIn || digTried ? 0 : hitsOnTheWay(bot, t0));
  // 20a3 (caveFlight.ts shooterDigMoves, the review): the flight on after the dig-in's no, watched window by window from where it said
  // no; got nowhere with a striker at hand (flightOnGotNowhere), the leg cut and into the wall once more (opts.digInStill: the walls
  // even in sight); once a flight.
  let onFrom: { x: number; z: number; t: number } | null = null;
  let onStill = false;
  let onTried = false;
  // 20a4 (caveFlight.ts shootersBarTheWayOut, the owner's word on 20a3's question 1): at a dead end with the shooters between the bot
  // and the way out, into the wall at its far end (opts.digInAtEnd), not back past them; once a flight.
  let endTried = false;
  // 5x: the shield's stops on the way (a fireball coming, no mob that strikes at hand).
  let shieldStops = 0;
  let shieldMs = 0;
  // 20a2 (flightWay.ts deadEndShieldStop): the stops for the shield on the leg to the dead end's far end, and their time.
  let endShields = 0;
  let endShieldMs = 0;
  // 22e (fleeAway.ts, the owner's word of 2026-12-07): no leg toward or through a known hostile. `awayNoWay`: the flight went no
  // further for it (the walls, a pillar, the fight with the shield below); `awayEndRead`: 13u's dead end read for it (once).
  let awayNoWay = false;
  let awayEndRead = false;
  // 22e (fleeAway.ts insideThem): the next pick is the line's (no way away, one that strikes at hand).
  let insidePick = false;
  const shotToBlock = (): Entity | null => {
    if (!flightKnobs.shieldStops || shieldMs >= FLIGHT_SHIELD_MS || !shieldInOffHand(bot) || bot.usingHeldItem) return null;
    const shot = incomingProjectile(bot) ?? burstDue(bot);
    if (!shot || (!isProjectile(shot) && shot.position.distanceTo(bot.entity.position) > 6)) return null;
    if (dangerous().some((e) => e.distance <= 3 && shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile")) return null;
    return shot;
  };
  const blockShot = async (): Promise<void> => {
    const t = Date.now();
    shieldStops += 1;
    stopNavigation(bot);
    try {
      let quiet = 0;
      while (Date.now() - t < 1200) {
        const shot = incomingProjectile(bot) ?? burstDue(bot);
        if (shot) {
          quiet = 0;
          await bot.lookAt(isProjectile(shot) ? shot.position : shot.position.offset(0, (shot.height ?? 1.8) * 0.85, 0), true);
          if (!bot.usingHeldItem) bot.activateItem(true);
        } else if ((quiet ||= Date.now()) && Date.now() - quiet >= 200) break;
        await sleep(ctx, 50);
      }
    } finally {
      if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
      shieldMs += Date.now() - t;
    }
  };
  try {
    // 10m, the owner's word: from a wave, back the way it came first (the trail's retreat: its stair, its tunnel; the seal
    // behind it against them), then the legs as ever from where that ended.
    if (opts.wave?.trail && opts.wave.trail.length >= MIN_RETREAT_TRAIL) {
      // The retreat's own walking rules (the body's, or with a mob at hand its leg's: trailStepMovements).
      bot.pathfinder.setMovements(usual);
      try {
        back = await retreat(ctx, opts.wave.trail, opts.wave.rewind, seal, stall, true);
      } finally {
        bot.pathfinder.setMovements(flightMovements(usual));
      }
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_back", back);
    }
    while (Date.now() - t0 < FLIGHT_MS && !(legs === 0 && (await pillarFromThree()))) {
      const feet = bot.entity.position.floored();
      // 9e: the witches weighed (witchesWeighed: those it runs from, and those that see the bot within 24): the cells read with their sight too.
      const witchesNow = witchWaysKnobs.round ? witchesWeighed(bot).map((e) => e.position) : [];
      const sightAt = witchesNow.length ? witchSightReader(bot, witchesNow) : undefined;
      const cells = reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, undefined, undefined, sightAt ? { sight: sightAt } : {});
      // 22e (fleeAway.ts): the cells reached by ways of which no cell leads toward a known hostile, read from where the bot stands
      // (the search's `pass`); the refuges are picked from them, the leg's walk keeps to them.
      const awayFrom = bot.entity.position.clone();
      // 22e (insideThem): a pick from among them is the line's (no away search, no shut cells, no watch of the way ahead).
      const awayMobs: AwayMob[] = fleeAwayKnobs.on && !insidePick ? awayMobsOf(bot) : [];
      insidePick = false;
      const awayBarred = awayMobs.length ? awayBar(awayFrom, awayMobs) : null;
      const awayCells = awayBarred ? reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, undefined, undefined, { ...(sightAt ? { sight: sightAt } : {}), pass: (x, y, z) => !awayBarred(x, y, z) }) : null;
      const awayKeys = awayCells ? new Set(awayCells.map((c) => `${c.x},${c.y},${c.z}`)) : null;
      const awayOk = (c: { x: number; y: number; z: number }): boolean => !awayKeys || awayKeys.has(`${c.x},${c.y},${c.z}`) || Math.hypot(c.x + 0.5 - awayFrom.x, c.z + 0.5 - awayFrom.z) <= 1.5;
      // 22e: a leg taken up again (after a seal, a strike met, the dig-in's no) only while its way there is away from them.
      if (resume && !awayOk(resume)) resume = null;
      // 7c: shut off behind the seal (no way to the bot, no line) is out of the group.
      const reach = seal.cells ? cellMap(cells) : null;
      // 8i: a witch that still sees the bot within WITCH_CLEAR keeps it going too (stillNear).
      const group = dangerous().filter((e) => (e.distance < FLIGHT_SAFE || stillShooting(e) || stillNear(bot, e, FLIGHT_SAFE)) && !(reach && shutOff(e, reach)));
      // After a seal: on to where the leg went.
      if (group.length === 0 && !resume) break;
      const here = bot.entity.position;
      const pocket = cells.enclosed && cells.length < FLIGHT_POCKET;
      // 7q: not into a pillager outpost (outpost.ts). 8g: nor into a spawner's reach, out of it from inside (spawners.ts).
      // 14e: nor into a bastion remnant of the Nether, out of it from inside (bastion.ts).
      // 9e: from a witch in sight the refuge out of its sight, not past it (witch.ts pickWitchRefuge); none such, the plain pick.
      const allowedAll = pocket ? [] : outsideSpawners(bot, outsideBastions(bot, outsideOutposts(bot, cells)));
      // 22e: of those, the ones the bot reaches away from every known hostile (the away search's cells, with its steps: the way round).
      const allowed = pocket || !awayCells ? allowedAll : outsideSpawners(bot, outsideBastions(bot, outsideOutposts(bot, awayCells)));
      const witchRefuge: { x: number; y: number; z: number } | null = !resume && !pocket && sightAt ? pickWitchRefuge(allowed, { x: here.x, y: here.y, z: here.z }, group.filter((e) => e.name !== "witch"), witchesNow, (c) => sightAt(c.x, c.y, c.z), ruledOut, legs > 0 ? start : undefined) : null;
      // 13u (deadEnd.ts): every one of the group a wither skeleton, the cells the bot reaches before them closed all round
      // (the bridge's stub ending in lava): its far end the refuge, the walls there (noWay below).
      if (!deadEndRead && !resume) {
        deadEndRead = true;
        deadEnd = deadEndOfFlight(bot, lookup, witherReadGroup(group));
        if (deadEnd) (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_dead_end", deadEnd);
      } else if (flightWayKnobs.deadEnd && legs > 0 && !resume && (!deadEnd || deadEndDone) && caveDeadEnds < 2 && normalizeDimension(bot.game?.dimension) === "overworld" && undergroundAt(bot)) {
        // 20a (flightWay.ts deadEndKind): in a cave read again after each leg till one is found (z20e-s6's crowd: at the first
        // pick the bot stood among them; the dead end showed once the first leg had run into it).
        const read = deadEndOfFlight(bot, lookup, witherReadGroup(group));
        if (read?.plain) {
          caveDeadEnds += 1;
          deadEnd = read;
          deadEndDone = false;
          (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_dead_end", read);
        }
      }
      // 22e: the dead end's far end only while the way there is away from them (or the bot is there).
      if (deadEnd && !deadEndDone && !resume && !awayOk(deadEnd.end)) deadEndDone = true;
      const toEnd = deadEnd !== null && !deadEndDone;
      // 14j (deadEnd.ts deadEndAheadReader, z13v-s6): from wither skeletons a refuge in a dead end ahead passed over while
      // one with a way on is there.
      const ahead: AheadReader | undefined = !toEnd && !resume && !witchRefuge && !pocket ? deadEndAheadOf(lookup, here, witherReadGroup(group)) : undefined;
      // 19c2 (caveFlight.ts groupFlightUpFrom, the owner's word): in a cave out of full gear the refuge at or over the feet, the
      // higher first (19c's `up`); none such, the pick as before.
      const upFrom: number | undefined = toEnd || resume || witchRefuge || pocket ? undefined : groupFlightUpFrom(bot, undergroundAt(bot));
      // 20a3 (caveFlight.ts awayFromShooters, the owner's word): upward only away from the shooters, never past them (those the flight
      // reads, within FLEE_DISTANCE and 4: one out of the group past 14 is where a leg can run to); none up, the cells away from them
      // at any level; none such, the pick as before.
      const shooters: Array<{ x: number; z: number }> = upFrom !== undefined ? groupShootersOf(dangerous()) : [];
      const upCells: typeof allowed = shooters.length ? allowed.filter((c) => awayFromShooters(here, c, shooters)) : allowed;
      const upOnly: { x: number; y: number; z: number } | null = upFrom !== undefined ? pickRefuge(upCells, { x: here.x, z: here.z }, group, ruledOut, legs > 0 ? start : undefined, ownWay, ahead, upFrom) : null;
      const upPick: { x: number; y: number; z: number } | null = upOnly ?? (upFrom !== undefined && shooters.length ? pickRefuge(upCells, { x: here.x, z: here.z }, group, ruledOut, legs > 0 ? start : undefined, ownWay, ahead) : null);
      const plainPick = (passed?: ReadonlySet<string>): { x: number; y: number; z: number; steps: number; safety: number } | null => pickRefuge(allowed, { x: here.x, z: here.z }, group, passed ? new Set([...ruledOut, ...passed]) : ruledOut, legs > 0 ? start : undefined, ownWay, ahead);
      const picked: { x: number; y: number; z: number } | null = toEnd && !resume ? deadEnd!.end : resume ?? witchRefuge ?? upPick ?? (pocket ? null : plainPick());
      // 29f (fleeRim.ts, z29f's bridge): with one that strikes at hand pursuing, the plain pick passes over a refuge where a blow's
      // push carries the bot over a deadly edge (a railing's top over the lava sea) while it has one that is not; none such, as before.
      const rimRead: { refuge: { x: number; y: number; z: number } | null; passed: Array<{ x: number; y: number; z: number }> } | null = fleeRimKnobs.on && picked && !toEnd && !resume && !witchRefuge && !upPick && !pocket && rimPursuer(group.map((e) => ({ distance: e.distance, kind: shieldKind((bot.entities[e.id] ?? e) as never) })))
        ? offTheRimPick<{ x: number; y: number; z: number }>(picked, plainPick, (c) => rimCell((p) => bot.blockAt(p), c, bot.health))
        : null;
      const refuge: { x: number; y: number; z: number } | null = rimRead && rimRead.passed.length > 0 ? rimRead.refuge : picked;
      if (rimRead && rimRead.passed.length > 0 && refuge) (bot as unknown as { emit(event: string, data: unknown): void }).emit("flee_rim", `at ${here.x.toFixed(1)},${here.y.toFixed(1)},${here.z.toFixed(1)}, health ${bot.health.toFixed(1)}: the refuge ${rimRead.passed.map((c) => `${c.x},${c.y},${c.z}`).join(" ")} passed over (a blow's push carries the bot over a deadly edge there, one that strikes at hand pursuing); the refuge ${refuge.x},${refuge.y},${refuge.z}`);
      if (ahead && ahead.passed.dead.length > 0) (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_dead_end_ahead", { passed: ahead.passed.dead, reads: ahead.passed.reads, refuge });
      resume = null;
      // 20a4 (caveFlight.ts shootersBarTheWayOut): 20a3's away pick found no cell away from the shooters (none 8 or more off, on from
      // where the flight began), and the pick as before goes back past them or nearer to one: a dead end, the shooters between the
      // bot and the way out (z19c-s3's side passage east of the water, its far end).
      const shootersEnd = !!opts.digInAtEnd && !endTried && upFrom !== undefined && shootersBarTheWayOut(here, refuge, shooters, upPick);
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_plan", { cells: cells.length, enclosed: cells.enclosed, refuge, group: group.length, ...(upFrom !== undefined ? { upFrom, up: upOnly !== null } : {}), ...(shooters.length ? { awayFrom: shooters.length, away: upCells.length } : {}), ...(shootersEnd ? { shootersEnd: true } : {}), ...(awayKeys ? { awayMobs: awayMobs.length, awayCells: allowed.length } : {}) });
      if (shootersEnd && opts.digInAtEnd) {
        // 20a4 (the owner's word): not back past them; at its far end, where the legs took the bot, into the wall (19c's nook, else its
        // walls where they close, a shooter in sight or not: runFromShooters). Nothing of either: the flight on as before.
        endTried = true;
        stopNavigation(bot);
        const since = Math.min(Date.now() - t0 + 100, CAVE_DIG_HITS_MS);
        dugIn = await opts.digInAtEnd(ctx, Math.max(hurtsWithin(bot, since), recentHits(bot, since).filter((hit) => isMob(bot, hit.id)).length));
        if (dugIn) break;
      }
      // 22e (fleeAway.ts, the owner's word): the refuge away from them in a dead end ahead (14j: none away has a way on), or none away
      // where the terrain has one (the line's pick goes toward or through them), or none at all after a leg with one of them within
      // AWAY_KEEP (cornered: the line ended the flight there): the flight goes no further that way. 13u's dead end read for it (once a
      // flight, on the group's strikers it runs from): its far end the refuge where the way there is away, 14k's pillar or 13u's walls
      // there. Else, with no refuge away, the walls where it stands, a pillar first from wither skeletons, the fight with the shield
      // the last resort (noWay below).
      const cornered = (): boolean => !!pickRefuge(allowedAll, { x: here.x, z: here.z }, group, ruledOut, legs > 0 ? start : undefined) || (legs > 0 && group.some((e) => e.distance < AWAY_KEEP));
      if (awayKeys && !toEnd && !resume && !pocket && !awayEndRead && (refuge ? !!ahead && ahead(refuge) : cornered())) {
        awayEndRead = true;
        const read = deadEndOfFlight(bot, lookup, witherReadGroup(group));
        if (read && awayOk(read.end)) {
          deadEnd = read;
          deadEndDone = false;
          (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_dead_end", { ...read, away: awayWords(awayFrom, awayMobs) });
          continue;
        }
      }
      if (!refuge && awayKeys && !toEnd && !pocket && cornered()) {
        // 22e (fleeAway.ts insideThem, z22e's place, group3): one that strikes at hand, among them already: no walls that close
        // round it and no fight in the middle of them; this pick is the line's (out between them), the next one the rule's again.
        if (fleeAwayKnobs.inside && insideThem(group.filter((e) => shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile").map((e) => e.distance))) {
          (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_inside", awayWords(awayFrom, awayMobs));
          insidePick = true;
          continue;
        }
        noWay = `every way on leads toward them (${awayWords(awayFrom, awayMobs)})`;
        awayNoWay = true;
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_away", noWay);
        break;
      }
      if (!refuge) {
        // No cell 8 across from here that the bot can walk to, or only a small pocket shut in all
        // round: the terrain closes it in (closed behind, lava or a drop on every side). Mobs alone
        // never make "no way out". After the first leg: as far as it goes. 13u: but a dead end behind the bot, wither
        // skeletons between it and the only way on, does, at its far end (deadEnd.ts; the walls after the leg there, below).
        if (legs === 0) noWay = pocket ? `a pocket of ${cells.length} cells shut in all round` : `${cells.length} cells reachable, none ${FLIGHT_MIN_AWAY} across from here`;
        break;
      }
      const from = bot.entity.position.clone();
      const legStart = Date.now();
      // toss1 (docs/phases/toss1.md): whether the leg began in the air (a blow's lift), for its record below.
      const legAir = !bot.entity.onGround;
      let outcome = "there";
      // The leg's walk: a step beside a mob that strikes costs more (5x); stopped for a shot to block.
      // 22e: the walk keeps to the cells away from them (none toward one is stepped on).
      const legMoves = flightMovements(usual, group.filter((e) => shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile").map((e) => e.position), from);
      bot.pathfinder.setMovements(awayBarred ? awayMovements(legMoves, awayBarred) : legMoves);
      // 22e: the plugin's live path, its way ahead read against the known hostiles where they are now (wayAheadToward).
      let wayNow: Array<{ x: number; y: number; z: number }> = [];
      const onPath = (r: { path?: Array<{ x: number; y: number; z: number }> }): void => {
        if (r?.path) wayNow = r.path;
      };
      if (awayBarred) bot.on("path_update" as never, onPath as never);
      let awayLook = 0;
      let towardNow = null as AwayMob | null;
      const leg = new AbortController();
      const onAbort = (): void => leg.abort(ctx.signal.reason);
      ctx.signal.addEventListener("abort", onAbort, { once: true });
      let blocking = false;
      // 20a2: the leg to the dead end's far end held for the shield at a shot.
      let endShield = false;
      let sealing = null as SealPlan | null;
      let sealLook = 0;
      let stood = null as string | null;
      let struck = null as Entity | null;
      stall.leg("away from the group");
      // 9e: with a witch's poison on, the leg cut for a meal where no witch sees the bot (witchMealWanted).
      let forMeal = false;
      const lookout = setInterval(() => {
        // 20a3: the flight on after the dig-in's no got nowhere (above): the leg cut, into the wall once more (below).
        if (onFrom && !onStill && !blocking && !sealing && bot.entity) {
          // Struck: a mob that strikes at hand now, or a blow at hand that landed in this window (the zombie a step off between two).
          const since = onFrom.t;
          const nowhere = flightOnGotNowhere(onFrom, bot.entity.position, Date.now(), mobsAtHand(bot).some((e) => plainStriker(bot, e)) || blowsOn(bot).some((b) => b.t >= since));
          if (nowhere) {
            onStill = true;
            const across = Math.hypot(bot.entity.position.x - onFrom.x, bot.entity.position.z - onFrom.z);
            (bot as unknown as { emit(event: string, data: unknown): void }).emit("walls", `the flight on got nowhere: ${across.toFixed(1)} across in ${((Date.now() - onFrom.t) / 1000).toFixed(1)} s, struck at hand: into the wall once more`);
            if (!leg.signal.aborted) leg.abort("the flight on got nowhere");
            return;
          }
          // On its way (or none at hand): the next window from here.
          if (nowhere === false) onFrom = { x: bot.entity.position.x, z: bot.entity.position.z, t: Date.now() };
        }
        if (!blocking && !sealing && !stood && !struck) stood = stall.check();
        if (stood) {
          if (!leg.signal.aborted) leg.abort(`stood still: ${stood}`);
        } else if (!blocking && !sealing && !struck && !digHit && (digHit = hitOnTheWay())) {
          // 20a: hit on the way, a mob that strikes at hand: into the wall now (below).
          leg.abort(`hit ${digHit} times on the way`);
        } else if (!blocking && !sealing && !struck && (struck = strikerNow())) {
          // 12r: a mob that strikes, its blow landed, at hand: met by the shield rule before the next leg (below).
          leg.abort(`struck at hand by ${struck.name ?? "a mob"}`);
        } else if (!blocking && !sealing && !forMeal && Date.now() - legStart >= 1000 && witchMealWanted(bot)) {
          forMeal = true;
          leg.abort("a meal out of a witch's sight");
        } else if (!blocking && !sealing && shotToBlock()) {
          blocking = true;
          leg.abort("a shot to block");
        } else if (!blocking && !sealing && toEnd && deadEndShot(bot, endShieldMs)) {
          // 20a2: on the leg to the dead end's far end, the shield toward the shot (the bow drawn, its arrow).
          blocking = true;
          endShield = true;
          leg.abort("a shot to block");
        } else if (awayBarred && !blocking && !sealing && !towardNow && Date.now() - awayLook >= AWAY_LOOK_MS && (awayLook = Date.now()) > 0 && (towardNow = wayAheadToward(bot.entity.position, wayNow, awayMobsOf(bot)))) {
          // 22e: the way ahead leads toward a known hostile now (one come into the way, or nearer): the leg cut, picked anew.
          leg.abort(`the way ahead leads toward ${towardNow.name}`);
        } else if (!blocking && !sealing && Date.now() - sealLook >= SEAL_LOOK_MS) {
          // 7c: the seal behind, looked for once in each new cell.
          sealLook = Date.now();
          sealing = seal.wanted();
          if (sealing) leg.abort("a seal behind");
        }
      }, 50);
      // 8v, the owner's word: from skeletons, a zigzag beside the leg's walk (shooterFight.ts), where both sides are floor.
      const unweave = opts.zigzag && opts.weave !== false ? zigzag(bot, () => sidesFloor(bot)) : null;
      try {
        await runGoal({ ...ctx, signal: leg.signal }, toEnd ? new goals.GoalBlock(refuge.x, refuge.y, refuge.z) : new goals.GoalNear(refuge.x, refuge.y, refuge.z, 1), Math.max(1000, Math.min(FLIGHT_LEG_MS, FLIGHT_MS - (Date.now() - t0))), toEnd ? "to the dead end's far end" : "away from the group");
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        outcome = towardNow ? `toward ${towardNow.name} ahead` : blocking ? "the shield up" : sealing ? "a seal behind" : onStill && !onTried ? "got nowhere after the dig-in's no" : stood ? "stood still" : digHit ? "hit on the way" : struck ? "struck at hand" : forMeal ? "a meal" : error instanceof ActionError ? error.code : "error";
        // The plugin found no way there (a rim or lava rule): the next best next time. 7s: nor one it stood still on.
        if (!blocking && !sealing && (stood || (error instanceof ActionError && error.code === "unreachable"))) ruledOut.add(`${refuge.x},${refuge.y},${refuge.z}`);
        // toss1: each leg that failed, for the trace (why the plugin had no way, where from, begun in the air or not).
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_leg", `to ${refuge.x},${refuge.y},${refuge.z} from ${from.x.toFixed(2)},${from.y.toFixed(2)},${from.z.toFixed(2)}${legAir ? " in the air" : ""}: ${outcome} in ${Date.now() - legStart} ms (${(error instanceof Error ? error.message : String(error)).slice(0, 200)})`);
      } finally {
        unweave?.();
        clearInterval(lookout);
        ctx.signal.removeEventListener("abort", onAbort);
        if (awayBarred) bot.removeListener("path_update" as never, onPath as never);
      }
      // 10p (z10j-s1: the leg's jump across a trench beside a wither skeleton, knocked back by its blows with the shield down,
      // 0.4 in 1.5 s): a leg cut for standing still with a wither skeleton at hand meets it by the shield rule before the next
      // (standing anyway: the shield up facing it until its blow lands on it, then one strike; witherPair.ts).
      const stallFoe = stood && !blocking && !sealing ? stallShieldAt(mobsAtHand(bot), shieldInOffHand(bot)) : null;
      if (stallFoe && bot.entities[stallFoe.id]) {
        const met = await fightMeleeWithShield(ctx, stallFoe.id, chooseWeapon(bot), WITHER_STALL_SHIELD_MS);
        if (stallShields.length < 4) stallShields.push(`${stallFoe.name} ${stallFoe.distance} off: ${met.text}`);
      }
      // 12r (flightStriker.ts, z11n-s5: four wither skeletons at hand struck six times as the flight ran past them, the shield
      // down): one whose blow landed and that is at hand met by the shield rule, then on to where the leg went.
      if (struck && bot.entities[struck.id] && !isDead(bot, struck)) {
        stopNavigation(bot);
        const weapon = chooseWeapon(bot);
        const met = await fightMeleeWithShield(ctx, struck.id, weapon, FLIGHT_STRIKER_MS, shieldedPlain, { rimGuard: () => guardTheRim(ctx, { weapon }), holdForBlow: (m) => holdForTheBlow(bot, m), pairWait: pairWaitFor(bot) });
        strikesMet.push(`${struck.name} ${Math.round(struck.position.distanceTo(bot.entity.position) * 10) / 10} off: ${met.text}`);
        resume = refuge;
      }
      if (blocking && endShield) {
        endShields += 1;
        endShieldMs += await shieldStopOnTheLeg(ctx);
      } else if (blocking) await blockShot();
      if (sealing) {
        await seal.place(ctx, sealing);
        // The block is a moment's stop, not the flight's end: on to where the leg went.
        resume = refuge;
      }
      if (legLog.length < 6) legLog.push(`${Math.round(bot.entity.position.distanceTo(from))} in ${((Date.now() - legStart) / 1000).toFixed(1)} s ${outcome}`);
      if (NOWHERE_OUTCOMES.has(outcome)) nowhereLegs += 1;
      // 20a: hit on the way: into the wall (19c's dig-in) or the walls where it stands; nothing of either, the flight on.
      if (digHit && opts.digIn) {
        digTried = true;
        stopNavigation(bot);
        dugIn = await opts.digIn(ctx, digHit);
        if (dugIn) {
          legs += 1;
          break;
        }
        // 20a3: the flight on, watched from here (opts.digInStill: the flight from shooters with the sight rule).
        if (opts.digInStill && bot.entity) onFrom = { x: bot.entity.position.x, z: bot.entity.position.z, t: Date.now() };
        digHit = 0;
        resume = refuge;
      }
      // 20a3 (caveFlight.ts shooterDigMoves): that flight on got nowhere with a striker at hand: into the wall once more, without the
      // sight rule; nothing of it (no nook, no walls that close), the flight on as before.
      if (onStill && !onTried && opts.digInStill) {
        onTried = true;
        onFrom = null;
        stopNavigation(bot);
        dugIn = await opts.digInStill(ctx, Math.max(CAVE_DIG_HITS, hitsOnTheWay(bot, t0)));
        if (dugIn) {
          legs += 1;
          break;
        }
        resume = refuge;
      }
      // 13u: at the dead end's far end (the leg there, or on its way again after a strike met: resume), the flight's own walls
      // where the terrain leaves no way out (noWay below: the walls, the hold in them, 11m's window at the feet); where the
      // leg ended elsewhere, the flight on as before.
      if (toEnd && !resume && !blocking && !sealing) {
        const feetNow = bot.entity.position.floored();
        if (feetNow.x === refuge.x && feetNow.z === refuge.z && Math.abs(feetNow.y - refuge.y) <= 1) {
          // 14k (pillarUp.ts pillarKnobs.deadEnd, on: the owner's decision of 2026-11-30): up a pillar by the ring out of their
          // reach (its hold, its blows from the top, its way down), not 13u's walls; where it did not get up, the flight on (13u's).
          // Nearer than DEAD_END_PILLAR_CLEAR from them at the read, the far end is a walls cell (deadEndCellOk): the walls, as the line.
          // 20a: read for a cave's plain strikers (deadEnd.plain): the walls.
          // 20a2: a walking shooter in sight at the read (deadEnd.seen): the walls (no pillar in its sight, 5l).
          const up = deadEndPillarWanted(pillarKnobs.deadEnd) && !deadEnd!.plain && !deadEnd!.seen && deadEnd!.end.clear >= DEAD_END_PILLAR_CLEAR ? await pillarOutOfReach(ctx, { near: FLEE_DISTANCE }) : null;
          if (up) deadEndPillar = `${deadEnd!.why}: to (${refuge.x}, ${refuge.y}, ${refuge.z}), ${deadEnd!.end.clear} from them; ${up.text}`;
          if (!up || up.up) {
            if (!up) noWay = `${deadEndWords(deadEnd!)}, at its far end (${refuge.x}, ${refuge.y}, ${refuge.z}), ${deadEnd!.end.clear} from them${endShields ? `; the shield up ${endShields} time${endShields === 1 ? "" : "s"} at its shots on the way (${(endShieldMs / 1000).toFixed(1)} s)` : ""}`;
            legs += 1;
            break;
          }
        }
        deadEndDone = true;
      }
      legs += 1;
      farthest = Math.max(farthest, Math.round(bot.entity.position.distanceTo(start)));
      // 14u (witherThree.ts `pillar`): at the leg's end, the pillar where none of them is within the clear.
      if (!toEnd && !resume && !blocking && !sealing && (await pillarFromThree())) break;
      if (bot.entity.position.distanceTo(from) < 1 && ruledOut.size >= 4) break;
      // 9e: a witch's poison on (mealOutOfWitchSight reads it), a meal where no witch sees the bot.
      const ate = await mealOutOfWitchSight(ctx);
      if (ate) witchMeals.push(ate);
    }
  } finally {
    clearInterval(watch);
    stall.stop();
    bot.pathfinder.setMovements(usual);
    stopNavigation(bot);
  }
  const moved = Math.round(bot.entity.position.distanceTo(start));
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const past = Number.isFinite(closest) ? `, within ${Math.round(closest * 10) / 10} of them on the way` : "";
  // 20a: dug into the wall (or walled in) after the blows on the way.
  if (dugIn) return `ran ${moved} blocks in ${secs} s (${legs} leg${legs === 1 ? "" : "s"}: ${legLog.join(", ")}${past}); ${dugIn}`;
  // 14k (pillarKnobs.deadEnd): up the dead end's pillar, out of their reach (its hold, its blows from the top, its way down).
  if (deadEndPillar && !deadEndDone) return `ran ${moved} blocks in ${secs} s (${legs} leg${legs === 1 ? "" : "s"}: ${legLog.join(", ")}${past}); ${deadEndPillar}`;
  // 14u (witherThree.ts `pillar`): up a pillar where the flight stood clear of them.
  if (threePillar) return `ran ${moved} blocks in ${secs} s (${legs} leg${legs === 1 ? "" : "s"}${legLog.length ? `: ${legLog.join(", ")}` : ""}${past}); ${threePillar}`;
  // 22e2: the no-way end (the terrain's or the away rule's), shared with the plain flight (fleeToRefuge, fleeWith).
  if (noWay) return await noWayEnd(ctx, dangerous, noWay, awayNoWay);
  // toss1 (flightNowhere.ts, tossKnobs.nowhere; cm4ib-01: 22 such flights in 6 s, each begun again at once, the shield down): every
  // leg failed, about where it began, the group still near: no way out, the no-way end as the away rule's (the shielded fight first
  // where a mob holds the walls or stands at them, the walls and the hold, the fight with the shield up where they do not close),
  // its words "no way out" first (the tick's quiet after it).
  if (tossKnobs.nowhere && flightGotNowhere({ legs, failed: nowhereLegs, moved, near: dangerous().filter((e) => e.distance < FLIGHT_SAFE).length, ended: false })) {
    return await noWayEnd(ctx, dangerous, nowhereWhy(legs, moved, legLog), true, NOWHERE_WORDS);
  }
  // 7c: what is still near is read after the wait (z1n-s6's "none within 14 now" was read before it, at the legs' end,
  // and reached the model 15 s and four arrows later, two skeletons 2 to 4 off).
  // gap1 (`afterSkeletons`): the group's flight's wait after it ends in a skeleton's sight too (tobycm1 run 17).
  const after = await afterFlight(ctx, { skeletons: !!opts.zigzag || !!opts.afterSkeletons });
  const feetNow = bot.entity.position.floored();
  const reachNow = seal.cells ? cellMap(reachableCells(lookup, { x: feetNow.x, y: feetNow.y, z: feetNow.z })) : null;
  const left = dangerous().filter((e) => e.distance < FLIGHT_SAFE);
  const shut = reachNow ? left.filter((e) => shutOff(e, reachNow)).length : 0;
  const where = left.length === 0 ? `none within ${FLIGHT_SAFE} now` : `${left.length} still within ${FLIGHT_SAFE}, nearest ${left[0].name} ${left[0].distance}${shut ? `, ${shut} of them shut off behind the seal` : ""}`;
  const stops = shieldStops ? `; the shield up ${shieldStops} time${shieldStops === 1 ? "" : "s"} on the way (${(shieldMs / 1000).toFixed(1)} s)` : "";
  const stallMet = `${stallShields.length ? `; stood still with a wither skeleton at hand, met by the shield rule: ${stallShields.join("; ")}` : ""}${strikesMet.length ? `; struck at hand in the flight, met by the shield rule ${strikesMet.length} time${strikesMet.length === 1 ? "" : "s"}: ${strikesMet.slice(0, 4).join("; ")}` : ""}`;
  return `${back ? `from a wave, back the way it came first: ${back}; then ` : ""}ran ${moved} blocks in ${secs} s (${legs} legs: ${legLog.join(", ")}; ${farthest} at most${past})${witchMeals.length ? `; ate ${witchMeals.join(", ")} out of a witch's sight` : ""}${stops}${stallMet}${seal.note ? `; ${seal.note}` : ""}${stall.text() ? `; ${stall.text()}` : ""}; ${where}; ${after}; do not walk back into them: from range, or one at a time as they come`;
}

/**
 * After the flight (5r): the bow at a mob that strikes coming on, in sight 6 to 24 off; a meal when
 * hurt; until one comes within 6 (the reflexes take it: one alone is fought with the shield, a group
 * run from again) or 15 s are up.
 */
async function afterFlight(ctx: ActionContext, opts: { skeletons?: boolean } = {}): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const from = bot.health;
  let shots = 0;
  let killed = 0;
  let ate = 0;
  // 5x: the wither effect after a flight kills a bot that got away hurt (5r's drills: 8 to 15 of a
  // drill's hurts): while it lasts the bot keeps away and eats to a full bar (a full bar with
  // saturation heals faster than the effect drains), up to AFTER_WITHER_MS.
  const witherId = bot.registry.effectsByName?.Wither?.id;
  const withering = (): boolean => witherId !== undefined && !!(bot.entity.effects as unknown as Record<number, unknown> | undefined)?.[witherId];
  const wasWithering = withering();
  while (Date.now() - t0 < (withering() ? AFTER_WITHER_MS : AFTER_FLIGHT_MS)) {
    const strikers = nearbyEntities(bot, { kind: "hostile", maxDistance: 24 }).filter((e) => !NOT_CHASED.has(e.name) && !NO_MELEE.has(e.name) && shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile");
    // 8v: after a flight from skeletons, no wait in their sight (the owner: away as fast as possible): the tick again.
    const seenBy = opts.skeletons ? skeletonsAbout(bot, (e) => entityInSight(bot, e))[0] : undefined;
    if (seenBy) return `${seenBy.name} in sight again ${Math.round(seenBy.position.distanceTo(bot.entity.position))} blocks away${ate ? `; ate ${ate}` : ""}`;
    const close = strikers.find((e) => e.distance <= AFTER_FLIGHT_NEAR);
    if (close) return `${close.name} came within ${close.distance}${shots ? `; ${shots} arrows, ${killed} killed` : ""}${ate ? `; ate ${ate}` : ""}`;
    // 8i: no wait in a witch's throw (witch.ts); the witch's rule next.
    const witch = witchThrowing(bot);
    if (witch) return `a witch ${witch.distance} blocks away sees the bot${shots ? `; ${shots} arrows, ${killed} killed` : ""}${ate ? `; ate ${ate}` : ""}`;
    const target = carriesBow(bot) ? strikers.map((e) => bot.entities[e.id]).find((e) => e && e.position.distanceTo(bot.entity.position) <= MAX_SHOT_DISTANCE && lineToTarget(bot, e) && !neutralInLine(bot, e)) : undefined;
    // 6h: the bow kept for the End (bowLock.ts): said once in a while when it would have shot.
    if (!target && strikers.length > 0 && holdsBowAndArrows(bot) && !carriesBow(bot)) bowHeldBack(bot, "after the flight, at the mobs coming on");
    if (target) {
      const result = await shoot(ctx, target, { shots: 3, timeoutMs: 8000, waitForLineMs: 500, moveForLine: false }).catch(() => null);
      if (result) {
        shots += result.shots;
        if (result.killed) killed += 1;
      } else await sleep(ctx, 250);
      continue;
    }
    // Not while the hand is in use already (a meal under way: mineflayer cancels it with an error a
    // second consume, and in one G run that error crashed the run's process).
    // 8i: a witch's poison as withering: the bar kept full, its saturation heals faster than Poison I takes (witch.ts).
    const poisoned = witchPoisonToCome(bot) > 0;
    if ((bot.health < RECOVER_TO_HEALTH || withering() || poisoned) && bot.food < 20 && !bot.usingHeldItem && chooseFood(bot)) {
      // 10p: a meal (or a shot, above) that fails at once is no reason to go round again at once: the reaction cut (the
      // settle limit for the next program, lava) makes every meal fail at once, and the loop then ran without a turn of the
      // event loop until its time was up (AFTER_WITHER_MS): 13 to 22 s of nothing, the bot standing under the blows (this
      // round's server test, z10j-s1's place: three deaths). The quarter second's wait ends the loop on the cut.
      if (await eat(ctx, poisoned ? chooseFood(bot, false, "saturation") ?? undefined : undefined).then(() => true, () => false)) ate += 1;
      else await sleep(ctx, 250);
      continue;
    }
    if (strikers.length === 0 && bot.health - witchPoisonToCome(bot) >= RECOVER_TO_HEALTH && !withering()) break;
    await sleep(ctx, 250);
  }
  const wither = wasWithering ? (withering() ? "; still withering" : "; the wither effect over") : "";
  return `${shots ? `${shots} arrows at them, ${killed} killed; ` : ""}${ate ? `ate ${ate}; ` : ""}health ${Math.round(from)} to ${Math.round(bot.health)}${wither}`;
}

export interface MeleeRead {
  /** The mob that strikes at hand: the one that hit the bot last, else the nearest; null when none. */
  atHand: EntityInfo | null;
  /** The hostiles at hand or near that can hurt the bot soon, nearest first (atHand among them). */
  near: EntityInfo[];
}

/**
 * Who is at hand (5r, pure for the tests): `hostiles` nearest first; `kindOf` the shield's kind of
 * each; `canHurt` whether it can reach the bot soon (a walking mob in sight, a blaze in sight); `hitBy`
 * the mob that hit the bot in the last 3 s. Ghasts and the dragon are not at hand.
 */
export function readMelee(hostiles: EntityInfo[], kindOf: (e: EntityInfo) => ShieldKind, canHurt: (e: EntityInfo) => boolean, hitBy: { id: number } | null): MeleeRead {
  const near = hostiles.filter((e) => e.distance <= GROUP_NEAR && !NO_MELEE.has(e.name) && !LEFT_TO_THE_PROGRAM.has(e.name) && canHurt(e));
  const strikers = near.filter((e) => e.distance <= MELEE_AT_HAND && kindOf(e) === "melee");
  const atHand = strikers.find((e) => e.id === hitBy?.id) ?? strikers[0] ?? null;
  return { atHand, near };
}

/** A pillar of three takes about 2 s on flat ground; one that takes longer is not going to work. */
const CLIMB_MS = 3500;
/** How high a climb goes: three above the ground, out of a wither skeleton's and an enderman's reach (climbRule.ts). */
const REFLEX_CLIMB = 3;
/** After the rest on top, how long the climb waits for the mob below to go before it is left to clean_up (5l). */
const CLIMB_DOWN_WAIT_MS = 12000;

/** Blocks the pathfinder can tower with. */
/** What the climb is built of: the pillar's blocks (4m: soul sand and the other Nether blocks too). */
const CLIMB_BLOCKS = PILLAR_BLOCKS;

function carriesClimbBlocks(bot: Bot): boolean {
  return CLIMB_BLOCKS.some((name) => bot.inventory.items().some((i) => i.name === name));
}

/**
 * Out of an enderman's reach: three blocks up a pillar of carried blocks. Its melee reach ends at
 * its own height, 2.9 blocks, and on a 1 by 1 pillar there is no ground beside the bot for it to
 * teleport to. In 4a the flight from one at health 8 ended with the enderman still on the bot.
 * Three above the ground it started from and no more (5l, climbRule.ts): the ground is found past
 * the body's own blocks, so a climb from the top of an earlier one adds nothing; built a step at a
 * time (pillar.ts), where the pathfinder's tower, aimed one above the third block so as to stand on
 * it, could build a fourth.
 * 14k (pillarUp.ts pillarKnobs.witherHigh, the owner's 2026-11-30: 4 from a wither skeleton): `up`, how far over the ground, and
 * the cap the same (4 from a wither skeleton: out of a jumping one's 3.65).
 */
async function climbAway(ctx: ActionContext, up = REFLEX_CLIMB): Promise<{ onTop: boolean; text: string }> {
  const { bot } = ctx;
  if (!carriesClimbBlocks(bot)) return { onTop: false, text: "no blocks to climb on" };
  const ground = reactionGround(bot) ?? groundUnderBot(bot);
  const feetY = (): number => Math.floor(bot.entity.position.y + 0.2);
  const target = ground + up;
  const standsOnTop = (): boolean => bot.entity.onGround && feetY() >= target;
  if (standsOnTop()) return { onTop: true, text: `already ${feetY() - ground} above the ground (y ${ground}), out of melee reach: no higher` };
  const p = bot.entity.position;
  const feet = new Vec3(Math.floor(p.x), feetY(), Math.floor(p.z));
  if (!climbRoomAbove(bot, up)) return { onTop: false, text: NO_ROOM_TO_CLIMB };
  const ends = Date.now() + CLIMB_MS;
  while (!standsOnTop() && climbBlocks(ground, feetY(), up, up) > 0 && Date.now() < ends) {
    const why = await stepUpOrWhy(ctx);
    if (why) return { onTop: false, text: `could not climb (${why}) from y ${feet.y}, at ${feetY()}` };
  }
  await waitFor(ctx, () => bot.entity.onGround, 1000, 50);
  const top = feetY();
  return standsOnTop()
    ? { onTop: true, text: `climbed from y ${feet.y} to ${top} up a pillar (${top - ground} above the ground), out of melee reach` }
    : { onTop: false, text: `climbed only from y ${feet.y} to ${top}` };
}

/** climbAway's words where the cells over the bot are not free (14k3: the low-health flight's end reads them, witherClimbKnobs.roof). */
const NO_ROOM_TO_CLIMB = "no room above to climb";

/** climbAway's room: the cells over the bot free for a climb `up` over its ground (14k3: read at a flight's leg's end too). */
function climbRoomAbove(bot: Bot, up: number): boolean {
  const ground = reactionGround(bot) ?? groundUnderBot(bot);
  const p = bot.entity.position;
  const feet = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
  for (let dy = 1; dy <= 2 + climbBlocks(ground, feet.y, up, up); dy++) {
    if (bot.blockAt(feet.offset(0, dy, 0))?.boundingBox !== "empty") return false;
  }
  return true;
}

const RECOVER_TO_HEALTH = 14;
const RECOVER_MS = 20000;

/**
 * After a flight: eat and stay put until health is back at 14, unless a hostile comes close again.
 * In 4a the bot was handed back at health 8 and the program walked straight back into the fight.
 */
async function recover(ctx: ActionContext, outOfReach = false, noRestInShot = false): Promise<string> {
  const { bot } = ctx;
  const from = bot.health;
  const until = Date.now() + RECOVER_MS;
  // 18j (blazeRest.ts): the covers taken from a blaze's fire in this rest, and what each did.
  const covers: string[] = [];
  const coverWords = (): string => (covers.length ? `; out of the blazes' sight first: ${covers.join("; ")}` : "");
  // 8i: a witch's poison, the health its net will still take counts as lost (witch.ts): the rest and the meals go on.
  while (bot.health - witchPoisonToCome(bot) < RECOVER_TO_HEALTH && Date.now() < until) {
    // Up a pillar the mobs below cannot reach; elsewhere one coming close ends the rest.
    if (!outOfReach && nearbyEntities(bot, { kind: "hostile", maxDistance: 5 }).length > 0) return `a hostile came close again at health ${Math.round(bot.health)}${noHealingWords(bot)}${coverWords()}`;
    // 8i (z2g-s3: 11 s at 8 off a witch, in its sight): no rest in a witch's throw; the reaction ends, the witch's rule next.
    const witch = witchThrowing(bot);
    if (witch) return `a witch ${witch.distance} blocks away sees the bot: no rest in its throw, at health ${Math.round(bot.health)}`;
    // 13w (bareShooterKnobs.rest): bare, no rest in a walking shooter's sight within its shots' reach; the next reaction moves on.
    const shooter = noRestInShot ? walkingShooterSees(bot) : undefined;
    if (shooter) return `a ${shooter.name} ${shooter.distance} blocks away sees the bot: no rest in its shots' reach, at health ${Math.round(bot.health)}`;
    // 14n (tridentSight.ts, z14a-s1: 5 s of this rest in a trident drowned's sight, two tridents, 7.4 to 2.4, then the zombie
    // that had followed): at night at the surface with a pickaxe and none at hand, no rest in its throw but below out of its
    // sight (nightBelow.ts goBelow, as 8i's witch in sight at night); not from a climb's top (its shaft the pillar's blocks).
    const thrower = outOfReach ? undefined : tridentThrower(bot, nearbyEntities(bot, { kind: "hostile", maxDistance: TRIDENT_SIGHT }));
    if (thrower && tridentBelowNow(bot)) {
      const below = await belowFromRest(bot, () => goBelow(ctx, { flee: (c) => flee(c, null, () => undefined), cause: "a drowned with a trident in sight: it throws wherever it sees the bot and follows it on land at night" }));
      noteTridentBelow(bot, below);
      return `a drowned with a trident ${thrower.distance} blocks away sees the bot: no rest in its throw, at health ${Math.round(bot.health)}; below, out of its sight: ${below}`;
    }
    // 18j (blazeRest.ts, z18b-s2: the rest after the low-health flight stood 16 s in the sight of blazes 16 to 35 off, three
    // fireballs, health 9 to 0): no rest in a blaze's fire; out of the sight of those that see the bot first.
    const seeing = blazeRestKnobs.cover && !outOfReach ? blazesSeeing(bot) : [];
    const step = restInBlazeFire({ on: blazeRestKnobs.cover, outOfReach, seeing: seeing.length, covers: covers.length });
    if (step === "end") return `${seeing.length === 1 ? `a blaze ${seeing[0].distance} blocks away sees` : `${seeing.length} blazes (nearest ${seeing[0].distance} blocks away) see`} the bot: no rest in their fire, at health ${Math.round(bot.health)}${coverWords()}`;
    if (step === "cover") {
      const [nearest, ...others] = seeing;
      const eyeOf = (id: number): Vec3 | null => {
        const s = bot.entities[id];
        return s?.position && !isDead(bot, s) ? s.position.offset(0, (s.height ?? 1.8) * 0.85, 0) : null;
      };
      const text = await coverFrom(ctx, nearest.id, restTrails.get(bot)?.() ?? [], () => eyeOf(nearest.id), () => others.map((o) => eyeOf(o.id)).filter((p): p is Vec3 => p !== null));
      covers.push(`${seeing.length} in sight (nearest ${nearest.distance} off): ${text}`);
      continue;
    }
    // 9m (z9g-s6): the meal within RECOVER_MEAL_MS, the hand's wait with it (eatWithin): the rest's loop comes round to
    // the hostile at hand above, not held at the hand for good.
    // 17j (burnMeal.ts lavaMealWanted): burning after the lava, the most saturating too (the owner's word).
    if (bot.food < 20 && chooseFood(bot)) await eatWithin(ctx, RECOVER_MEAL_MS, witchPoisonToCome(bot) > 0 || lavaMealWanted(bot, true) ? chooseFood(bot, false, "saturation") ?? undefined : undefined).catch(() => undefined);
    await sleep(ctx, 500);
  }
  return `${bot.health > from ? `healed from ${Math.round(from)} to ${Math.round(bot.health)}` : `still at health ${Math.round(bot.health)}${noHealingWords(bot)}`}${coverWords()}`;
}

/** 18j (blazeRest.ts): the way the bot came (Reflexes' trail), by bot, for the rest's cover from a blaze's fire. */
const restTrails = new WeakMap<Bot, () => TrailPoint[]>();

/**
 * 18j (blazeRest.ts): the blazes within BLAZE_REST_RANGE whose eyes see the bot's (nothing solid between, the climb rule's
 * sight: climbRule.ts shooterSeeing), nearest first. The rest's own reading, as its other looks (a reaction reads the mobs it
 * answers as before, mobKnown.ts).
 */
function blazesSeeing(bot: Bot): EntityInfo[] {
  if (!bot.entity) return [];
  const eyes = bot.entity.position.offset(0, EYE_HEIGHT, 0);
  return nearbyEntities(bot, { kind: "hostile", maxDistance: BLAZE_REST_RANGE, name: "blaze" }).filter((e) => {
    const blaze = bot.entities[e.id];
    if (!blaze?.position) return false;
    const from = blaze.position.offset(0, (blaze.height ?? 1.8) * 0.85, 0);
    const distance = from.distanceTo(eyes);
    return distance < 0.5 || !bot.world.raycast(from, eyes.minus(from).normalize(), distance);
  });
}

/**
 * 12n (z11k-s1: five flights in the night's last 90 s at health 7, the bar at 17, nothing to eat; each rest said "a hostile
 * came close again at health 7"): the rest's words say when the health cannot come back (the bar under 18 and nothing
 * carried the body eats), else "".
 */
export function noHealingWords(bot: Pick<Bot, "food" | "health">, food: string | null = chooseFood(bot as Bot)): string {
  if (bot.food >= HEALS_FROM_FOOD || bot.health >= 20 || food) return "";
  return `; no healing: the hunger bar ${bot.food}/20 is under 18 and nothing is carried to eat`;
}

/**
 * 9m: a meal in the rest after a flight given up after this, the wait for the hand in it (a cooked beef takes 1.6 s). In
 * z9g-s6 the rest's meal waited for a hand a program held for good, 14 s under a zombie's blows, the rest's look for a
 * hostile at hand never coming round.
 */
export const RECOVER_MEAL_MS = 4000;

/** 9m: `eat` under its own abort: the caller's, or `ms` up (the hand's wait ends with it, context.ts Mutex.run). */
export async function eatWithin(ctx: ActionContext, ms: number, item?: string): Promise<{ ate: string; food: number }> {
  const meal = new AbortController();
  const onAbort = (): void => meal.abort(ctx.signal.reason);
  if (ctx.signal.aborted) meal.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => meal.abort("the meal took too long"), ms);
  try {
    return await eat({ ...ctx, signal: meal.signal }, item);
  } finally {
    clearTimeout(timer);
    ctx.signal.removeEventListener("abort", onAbort);
  }
}

/** 6a: an arrival through a portal counts this long even before the bot is seen in the arrival portal. */
const PORTAL_ARRIVAL_MS = 15000;
/** 6a: blocks enough to close a one-wide passage (feet and head) toward the mobs. */
const CORNER_BLOCKS = 2;
/** Mobs this near (across) in a way's direction stand in it. */
const IN_THE_WAY = 4;

/**
 * 6a: in a one-wide passage (walled at head height on 5 or more of the 8 sides) whose every way out (a
 * side open at the feet or the head) has a mob in it within IN_THE_WAY, and every hostile within
 * ATTACKER_RANGE a plain melee mob (the zombie kind: no shooter, no mob the shield rule fights, no
 * creeper, no cube): the words for it, else null. The digDown stair's foot is one: the step ahead not
 * dug, the only way out the stair back up.
 */
export function corneredBy(bot: Bot, hostiles: EntityInfo[]): string | null {
  const near = hostiles.filter((e) => e.distance <= ATTACKER_RANGE);
  if (near.length === 0) return null;
  for (const e of near) {
    const entity = bot.entities[e.id];
    if (!entity || SHOOTERS.has(e.name) || NOT_CHASED.has(e.name) || alwaysFled(e.name) || CUBES.has(e.name) || e.name === "enderman") return null;
    if (shieldKind(entity as never) !== "plain") return null;
  }
  if (!walledIn(bot)) return null;
  const feet = bot.entity.position.floored();
  const open = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "empty";
  const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => open(feet.offset(dx, 0, dz)) || open(feet.offset(dx, 1, dz)));
  if (ways.length === 0) return null;
  const p = bot.entity.position;
  for (const [dx, dz] of ways) {
    const blocked = near.some((e) => {
      const ox = e.position.x - p.x;
      const oz = e.position.z - p.z;
      const along = ox * dx + oz * dz;
      return along > 0.3 && Math.hypot(ox, oz) <= IN_THE_WAY && along >= Math.abs(ox * dz - oz * dx);
    });
    if (!blocked) return null;
  }
  const names = [...new Set(near.map((e) => e.name))].join(", ");
  return `in a one-wide passage with its only way out through ${near.length} ${names}`;
}

/**
 * 6x: why the terrain leaves the bot no way out from `hostiles` (the group to get away from), by the group flight's
 * own test (fleeGroup: a closed pocket of fewer than FLIGHT_POCKET cells, or no cell FLIGHT_MIN_AWAY across to walk
 * to); null when there is a way, or nothing to get away from. Mobs are no obstacle (through them is a way out).
 * 7d: the cells by walls.ts's wayOutCells, from where the bot comes down when it is in the air: water is a way (swum
 * through, sunk or climbed in, a fall into it no fall), and a carpet is walked on (z1n-s5: on its own pillar's top in a
 * waterfall, "a pocket of 1 cells", the water round it the way down). And a closed pocket is one only while none of
 * its cells is FLIGHT_SAFE from the group (z1n-s8: "a pocket of 182 cells" in a lush cave, a skeleton 7.5 off: room
 * to get out of its sight, walled in instead).
 */
export function shutInBy(bot: Bot, hostiles: EntityInfo[]): string | null {
  const group = hostiles.filter((e) => !NO_MELEE.has(e.name) && !LEFT_TO_THE_PROGRAM.has(e.name));
  if (group.length === 0) return null;
  const lookup = cellLookupOf(bot);
  const feet = bot.entity.position.floored();
  const cells = wayOutCells(lookup, landingOf(lookup, { x: feet.x, y: feet.y, z: feet.z }));
  const here = bot.entity.position;
  if (!pickRefuge(cells, { x: here.x, z: here.z }, group)) return `${cells.length} cells reachable, none ${FLIGHT_MIN_AWAY} across from here`;
  if (cells.enclosed && cells.length < FLIGHT_POCKET) {
    const room = Math.max(0, ...cells.filter((c) => !c.hot).map((c) => Math.min(...group.map((e) => Math.hypot(c.x + 0.5 - e.position.x, c.z + 0.5 - e.position.z)))));
    if (room < FLIGHT_SAFE) return `a pocket of ${cells.length} cells shut in all round, none ${FLIGHT_SAFE} from ${group.length === 1 ? `the ${group[0].name}` : `the ${group.length}`}`;
  }
  return null;
}

/** 7d: the world's cells for the pure searches (walls.ts), null where not loaded. */
function cellLookupOf(bot: Bot): CellLookup {
  return (x, y, z) => {
    const id = bot.world.getBlockStateId(new Vec3(x, y, z));
    return id === undefined || id === null ? null : (bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined);
  };
}

/**
 * 7d: the walls round the bot's cell (walls.ts planWalls), or round `feet`: from where it comes down when it is in the
 * air (z1n-s8 at 15.56: the break-off began in a fall of 6, its walls round a cell in the air, 0 placed). The mobs and
 * all else in the way of a block within 4.
 */
export function wallPlanOf(bot: Bot, feet?: Vec3): WallPlan {
  const lookup = cellLookupOf(bot);
  const here = bot.entity.position.floored();
  const at = feet ? { x: feet.x, y: feet.y, z: feet.z } : landingOf(lookup, { x: here.x, y: here.y, z: here.z });
  // 10u: the Nether forests' vines and fungi in a wall's cell are broken, then filled (walls.ts WALL_PLANTS).
  // 27b (walls.ts edgeHelperOf): a side over a drop with its helper under the edge, but where that click was given up.
  const givenUp = edgeGivenUpOf(bot);
  return planWalls(lookup, at, mobsInTheWayOf(bot), (name) => REPLACEABLE.has(name), (name) => WALL_PLANTS.has(name), undefined, (h) => !givenUp.has(`${h.x},${h.y},${h.z}`));
}

/**
 * 27b (walls.ts edgeHelperOf, edgeWallKnobs): the helpers under a side over a drop whose click the walls under way gave up (refused
 * EDGE_TRIES times: no lean brought its face into sight, the server kept it out): that side is planned over a drop as before
 * (counted shut by 7d's walls and wall3's hold) until the next walls begin.
 */
const edgeGivenUp = new WeakMap<Bot, Set<string>>();
function edgeGivenUpOf(bot: Bot): Set<string> {
  let set = edgeGivenUp.get(bot);
  if (!set) {
    set = new Set();
    edgeGivenUp.set(bot, set);
  }
  return set;
}
/** 27b: a helper's click tried this often before the side is planned over a drop as before (as every wall cell's tries). */
const EDGE_TRIES = 3;

/**
 * old3b (walls.ts partialWallKnobs): the wall's cell round `feet` that holds a stair the carried tools dig within PARTIAL_DIG_MS
 * and that a block can fill once it is dug (planWalls' `digFirst`), or null.
 */
function stairCellOf(bot: Bot, feet: Vec3): Vec3 | null {
  const plan = planWalls(cellLookupOf(bot), { x: feet.x, y: feet.y, z: feet.z }, mobsInTheWayOf(bot), (name) => REPLACEABLE.has(name), (name) => WALL_PLANTS.has(name), (name, cell) => partialWall(name) && !!partialDigOf(bot, new Vec3(cell.x, cell.y, cell.z)));
  for (const side of plan.sides) for (const c of side.cells) if (c.dig && c.state === "fill") return new Vec3(c.x, c.y, c.z);
  return null;
}

/**
 * old3b (walls.ts partialWallKnobs): the stair in `cell` and the tool that digs it within PARTIAL_DIG_MS (one that makes it drop;
 * the hand only where the hand harvests it and is that quick), or null. 27c (walls.ts fenceWallKnobs): `kind` fenceBlock, the
 * fence there and its tool within FENCE_DIG_MS, the same way.
 */
function partialDigOf(bot: Bot, cell: Vec3, kind: (name: string) => boolean = partialWall): { block: NonNullable<ReturnType<Bot["blockAt"]>>; tool: string | null } | null {
  const block = bot.blockAt(cell);
  if (!block || !kind(block.name)) return null;
  const choice = chooseTool(bot, block, false);
  if (!choice.harvests) return null;
  const ms = block.digTime(choice.item ? choice.item.type : null, false, false, false, [], bot.entity.effects);
  return ms <= (kind === fenceBlock ? FENCE_DIG_MS : PARTIAL_DIG_MS) ? { block, tool: choice.item?.name ?? null } : null;
}

/** 7d: the mobs and all else in the way of a block within 4 (walls.ts keepsBlocksOut), as boxes. */
function mobsInTheWayOf(bot: Bot): Array<{ name: string; box: ReturnType<typeof boxOf> }> {
  return Object.values(bot.entities)
    .filter((e) => e !== bot.entity && !!e.position && keepsBlocksOut(e) && !isDead(bot, e) && e.position.distanceTo(bot.entity.position) <= 4)
    .map((e) => ({ name: e.name ?? "mob", box: boxOf(e.position, e.width ?? 0.6, e.height ?? 1.8) }));
}

/** 13n: skeletons of the kind (shooterFight.ts SKELETON_KINDS) this near make the cell over the head a wall of the walls. */
const ROOF_SKELETONS_WITHIN = 20;

/**
 * 13n: the walls' roof round `feet` (walls.ts roofOf: the cell over the head open to the side at its height, a face to place
 * it against in sight), with a skeleton of the kind within ROOF_SKELETONS_WITHIN; else null (and with roofKnobs off).
 * z12h-s8: walled in a pit in a lush cave's floor, the cell over the head open to the cave on three sides, shot dead in it.
 */
function roofPlanOf(bot: Bot, feet: Vec3): RoofCell | null {
  if (!roofKnobs.on) return null;
  // 13u (climbersAbout): or wither skeletons about where a rim beside the walls lets them climb in over them.
  // 18k (walls.ts roofKnobs.always, the owner's word): in all walls.
  if (!roofKnobs.always && !nearbyEntities(bot, { kind: "hostile", maxDistance: ROOF_SKELETONS_WITHIN }).some((e) => SKELETON_KINDS.has(e.name)) && !blazesAbout(bot) && !climbersAbout(bot, feet)) return null;
  return roofOf(cellLookupOf(bot), { x: feet.x, y: feet.y, z: feet.z }, mobsInTheWayOf(bot), (name) => REPLACEABLE.has(name));
}

/** 13q: a blaze this near (its fireballs over the walls' top, its blows over their tops) makes the cell over the head a wall cell. */
const ROOF_BLAZES_WITHIN = 16;
/** 13q: the jump's top (the feet's rise), the click once the feet are this far up (the eyes over the wall's top face). */
const JUMP_RISE = 1.25;
const JUMP_CLICK = 0.45;
/**
 * 13q: no jump with a blaze this near the jump's path (a blaze strikes within 2: the game's blaze attack, at a squared distance
 * under 4), at most so many jumps. 13q's review: 2.5 (was 3, from the jump's top only): the reach and half a block for the
 * blaze's drift in the jump's 0.8 s (within its fireballs' range a blaze keeps its place, no move toward its target beyond 2),
 * from the nearest point of the jump's path (the feet to its top). The drill on server 3: a blaze 2.7 to 2.9 from the jump's
 * top held the roof out for the whole 45 s in 2 of 6 fix reps (one dead of the open top's fireballs, as the punch alone).
 */
const JUMP_CLEAR = 2.5;
const JUMP_TRIES = 3;

/** 13q: blazes about within ROOF_BLAZES_WITHIN (the knob on). */
function blazesAbout(bot: Bot): boolean {
  return roofKnobs.blazes && nearbyEntities(bot, { kind: "hostile", maxDistance: ROOF_BLAZES_WITHIN }).some((e) => e.name === "blaze");
}

/**
 * 13q: the block a jump puts on a wall's top so that the roof has something to be placed against (walls.ts roofStepOf), with
 * blazes about; else null. z12c-s7: walled in by a blaze spawner's cage room, the cell over the head open to its air: no roof.
 */
function jumpRoofPlanOf(bot: Bot, feet: Vec3, order: ReadonlyArray<readonly [number, number]> = WALL_SIDE_ORDER): RoofStep | null {
  // 13u: or wither skeletons about where a rim beside the walls lets them climb in (climbersAbout).
  // 18k (walls.ts roofKnobs.always, the owner's word): in all walls.
  if (!roofKnobs.on || !(roofKnobs.always || blazesAbout(bot) || climbersAbout(bot, feet))) return null;
  return roofStepOf(cellLookupOf(bot), { x: feet.x, y: feet.y, z: feet.z }, mobsInTheWayOf(bot), (name) => REPLACEABLE.has(name), order);
}

const WALL_SIDE_ORDER: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** 13q's review: the jump's span (the rise, the click, the landing), the burst due within it holds the jump. */
const JUMP_SPAN_MS = 1000;

/**
 * 13q: why no jump now (its words), else null: a blaze within JUMP_CLEAR of the jump's path, or (13q's review: the drill's
 * fix rep 2 on server 3 died of the open top's fireballs where the punch alone lived) a shot on its way (shield.ts
 * shotComing: a projectile coming at the bot, a bow drawn) or a known blaze's burst due within JUMP_SPAN_MS. The jump lowers
 * the shield and lifts the body over the walls' top, so it goes only where the guard would not have the shield up: the roof
 * path no worse than the punch alone. Exported for its unit test (fireWalls13q.test.ts).
 */
export function jumpHeldBy(bot: Bot, feet: Vec3): string | null {
  const p = bot.entity.position;
  // The jump's path: the bot's column from where it stands to the jump's top; its nearest point to a blaze.
  const onPath = (e: Entity): Vec3 => new Vec3(p.x, Math.min(Math.max(e.position.y, p.y), feet.y + JUMP_RISE), p.z);
  const near = Object.values(bot.entities).find((e) => e.name === "blaze" && !!e.position && !isDead(bot, e) && e.position.distanceTo(onPath(e)) < JUMP_CLEAR);
  if (near) return `a blaze ${near.position.distanceTo(onPath(near)).toFixed(1)} from the jump's path`;
  const known = (e: Entity): boolean => mobKnown(bot, e);
  const shot = shotComing(bot, false, known) ?? (shieldKnobs.burst ? burstDue(bot, Date.now() + JUMP_SPAN_MS, known) : null);
  if (!shot) return null;
  const distance = shot.position.distanceTo(bot.entity.position).toFixed(1);
  return isProjectile(shot) ? `a ${shot.name} coming at the bot from ${distance}` : shot.name === "blaze" ? `a blaze's burst due from ${distance}` : `a ${shot.name} drawing at the bot from ${distance}`;
}

/**
 * 13q's review: why the tick's roof_up does not start now with the walls round the bot among blazes (its words), else
 * null: a shot coming or due (the guard's own trigger, shield.ts shotComing: its shield goes first), no cell for a roof or
 * for the jump's block, the jump held (jumpHeldBy). The roof_up's own when it may.
 */
export function roofUpHeldBy(bot: Bot, feet: Vec3, step: RoofStep | null, roof: RoofCell | null): string | null {
  const shot = shotComing(bot, true, (e) => mobKnown(bot, e));
  if (shot) return `the shield first: ${shot.name} ${isProjectile(shot) ? "coming" : shot.name === "blaze" ? "with its burst due" : "drawing"} at ${shot.position.distanceTo(bot.entity.position).toFixed(1)}`;
  if (step) return jumpHeldBy(bot, feet);
  if (roof?.state === "fill") return null;
  return roof ? `the roof's cell held by ${roof.mob ?? "a mob"}` : "no cell for the jump's block on a wall's top, nothing to hold a roof";
}

/**
 * 13q: a block on a wall's top in a jump (walls.ts roofStepOf's cell): the block in hand, the jump, the click once the feet
 * are JUMP_CLICK up (the eyes over the wall's top face), as a player does; the landing waited for. Null when it went in,
 * else why not. The shield is the caller's. chk2 (wallJump.ts, wallJumpKnobs.lookFirst): the look turned to the wall's top
 * before the jump and the click in the tick after the rise, through the player's hook; 13q's mc.place after the rise turned
 * and held its look in the air and clicked after the landing in 6 of 10 reps (lookAudit8b's walls, OFF target).
 */
async function jumpBlockOnWall(ctx: ActionContext, feet: Vec3, step: RoofStep): Promise<string | null> {
  const { bot } = ctx;
  const cell = new Vec3(step.x, step.y, step.z);
  // 20b2 (wallBlocks.ts wallBlockFor): a block that does not burn where lava sets one alight, planks there only with nothing else.
  const block = wallBlockFor(bot, cell);
  if (!block) return "no blocks";
  const item = bot.inventory.items().find((i) => i.name === block);
  if (item && bot.heldItem?.name !== block) await bot.equip(item, "hand").catch(() => undefined);
  try {
    if (wallJumpKnobs.lookFirst) return await jumpClickOnWallTop(ctx, cell, block, JUMP_CLICK);
    bot.setControlState("jump", true);
    const up = await waitFor(ctx, () => bot.entity.position.y >= feet.y + JUMP_CLICK, 700, 10);
    bot.setControlState("jump", false);
    if (!up) return "the jump did not rise";
    await place(ctx, block, cell, { quickRefusal: true, stayPut: true, noLean: true });
    return null;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return `the block at (${cell.x}, ${cell.y}, ${cell.z}): ${(error instanceof Error ? error.message : String(error)).slice(0, 100)}`;
  } finally {
    letGoOfJump(bot);
    bot.setControlState("jump", false);
    await waitFor(ctx, () => bot.entity.onGround, 1500, 50);
  }
}

/** 13q: the tick's roof_up at most this often (a try that found a blaze too near or failed). */
const ROOF_UP_EVERY_MS = 3000;
/** 13q's review: the same reason for a held roof_up said again at most this often. */
const ROOF_HELD_NOTE_MS = 2000;

/**
 * 13q: the roof over a bot in its walls among blazes (the tick's roof_up: sealedAround, the cell over the head open, a blaze
 * within ROOF_BLAZES_WITHIN), as the walls' own (bunker's): a jump's block on a wall's top first where nothing holds a roof
 * (jumpHeldBy: no blaze near the jump's path, no shot coming or due), then the roof against what holds it, from where the bot stands. What it did.
 */
async function roofUp(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const note = (what: string): void => void (bot as unknown as { emit(event: string, data: unknown): void }).emit("walls", `at (${feet.x}, ${feet.y}, ${feet.z}): ${what}`);
  const parts: string[] = [];
  const step = jumpRoofPlanOf(bot, feet);
  if (step) {
    const near = jumpHeldBy(bot, feet);
    if (near) return `no jump for the roof: ${near}`;
    if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
    const why = await jumpBlockOnWall(ctx, feet, step);
    if (why) return `the jump's block for the roof not put: ${why}`;
    parts.push(`a block on the ${step.side} wall's top at (${step.x}, ${step.y}, ${step.z}) in a jump`);
  }
  const roof = roofPlanOf(bot, feet);
  // 20b2: the roof's block by the lava as the walls' (wallBlockFor).
  const block = roof ? wallBlockFor(bot, roof) : null;
  if (roof && roof.state === "fill" && block) {
    try {
      await place(ctx, block, new Vec3(roof.x, roof.y, roof.z), { quickRefusal: true, stayPut: true, noLean: true });
      parts.push("the roof over the head");
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      parts.push(`the roof not put: ${(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
    }
  }
  const text = parts.join("; ") || "nothing to put";
  note(`roof_up: ${text}`);
  return text;
}

/**
 * 10u: the plant in `cell` that no placed block replaces but one click breaks (walls.ts WALL_PLANTS: z10m-s7's twisting
 * vines in the walls' north and south cells) broken, as a player breaks it before the block goes in: the shield down
 * (`lower`), a look at it, the dig (no time: hardness 0). Nothing when the cell holds none.
 */
async function breakPlantIn(ctx: ActionContext, cell: Vec3, lower: () => void): Promise<void> {
  const { bot } = ctx;
  const plant = bot.blockAt(cell);
  if (!plant || !WALL_PLANTS.has(plant.name)) return;
  lower();
  await bot.lookAt(cell.offset(0.5, 0.5, 0.5), true);
  await guarded(ctx, bot.dig(plant, true), { timeoutMs: 1500, cancel: () => bot.stopDigging(), what: `breaking the ${plant.name} in the wall's cell` });
  await waitFor(ctx, () => !WALL_PLANTS.has(bot.blockAt(cell)?.name ?? ""), 500, 25);
}

/**
 * old3b (walls.ts partialWallKnobs): the stair in `cell` (stairCellOf) dug out before the block goes in, as a player digs it: its
 * tool in the hand, the shield down (`lower`), a look at it, the dig. Nothing when the cell holds none or none of the carried
 * tools digs it in time. Says what it dug.
 */
async function digPartialIn(ctx: ActionContext, cell: Vec3, lower: () => void, kind: (name: string) => boolean = partialWall): Promise<string | null> {
  const { bot } = ctx;
  if (kind === fenceBlock ? !fenceWallKnobs.dig : !partialWallKnobs.dig) return null;
  const dig = partialDigOf(bot, cell, kind);
  if (!dig) return null;
  lower();
  // As blocks.ts digs what lies in the way: the tool and the dig under the hand (the reaction's wait for it, context.ts).
  await ctx.hand.run(async () => {
    const item = dig.tool && bot.heldItem?.name !== dig.tool ? bot.inventory.items().find((i) => i.name === dig.tool) : undefined;
    if (item) await bot.equip(item, "hand").catch(() => undefined);
    await bot.lookAt(cell.offset(0.5, 0.5, 0.5), true);
    await guarded(ctx, bot.dig(dig.block, true), { timeoutMs: PARTIAL_DIG_MS + 1500, cancel: () => bot.stopDigging(), what: `digging the ${dig.block.name} out of the wall's cell` });
  });
  await waitFor(ctx, () => !kind(bot.blockAt(cell)?.name ?? ""), 500, 25);
  return dig.block.name;
}

/**
 * old3b (bruteWalls.ts keepWalls): why the walls round the bot are kept now (a brute within 16), or null. The brute as tidy.ts's
 * safety reads it (`safetyOf`: nearbyEntities, the profile's perception): from inside the walls the reflexes' sight does not
 * know it (job L4a: clean_up began with it 10.1 to 13.2 off in each rep), and the cleanup stops for it at 10 so read.
 */
function wallsKeptFor(bot: Bot): string | null {
  if (!bruteWallsKnobs.keep) return null;
  const brute = nearbyEntities(bot, { kind: "hostile", maxDistance: KEEP_BRUTE_WITHIN }).find((e) => HELD_WALL_KINDS.has(e.name)) ?? null;
  return brute ? keepWalls({ inWalls: sealedAround(bot), brute: { name: brute.name, distance: brute.distance } }) : null;
}

/** old3b: how far the nearest piglin brute known is from the middle of `cell` (Infinity with none). */
function bruteClearOf(bot: Bot, cell: Vec3): number {
  const middle = cell.offset(0.5, 0.5, 0.5);
  let best = Infinity;
  for (const e of knownHostiles(bot, 16)) {
    if (!HELD_WALL_KINDS.has(e.name)) continue;
    const at = bot.entities[e.id]?.position;
    if (at) best = Math.min(best, at.offset(0, 0.9, 0).distanceTo(middle));
  }
  return best;
}

/**
 * old3b (walls.ts partialWallKnobs): the stair in the wall's `cell` dug out and the cell filled at once, the click tried up to
 * three times (the cell is open between the dig and the block). What came of it.
 */
async function replaceStair(ctx: ActionContext, cell: Vec3, kind: (name: string) => boolean = partialWall): Promise<{ dug: string | null; placed: boolean; why: string }> {
  const { bot } = ctx;
  const lower = (): void => {
    if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
  };
  let dug: string | null = null;
  let why = "";
  try {
    dug = await digPartialIn(ctx, cell, lower, kind);
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    why = (error instanceof Error ? error.message : String(error)).slice(0, 100);
  }
  if (!dug && kind(bot.blockAt(cell)?.name ?? "")) return { dug: null, placed: false, why: why || "not dug" };
  for (let tries = 0; tries < 3; tries++) {
    const block = wallBlockFor(bot, cell);
    if (!block) return { dug, placed: false, why: "no block to fill it with" };
    try {
      await place(ctx, block, cell, { quickRefusal: true, stayPut: true, noLean: true });
      return { dug, placed: true, why: "" };
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      why = (error instanceof Error ? error.message : String(error)).slice(0, 100);
      await sleep(ctx, 150);
    }
  }
  return { dug, placed: false, why };
}

function replaceStairText(r: { dug: string | null; placed: boolean; why: string }): string {
  if (r.placed) return `${r.dug ?? "the stair"} dug out, the cell filled`;
  return r.dug ? `${r.dug} dug out, the cell not filled: ${r.why}` : `not dug: ${r.why}`;
}

/**
 * 7d: the break-off walls in only where the walls can go up. Against what strikes (`melee`: the shut-in walls, a
 * one-wide passage's): every side closed, fillable, held by a mob (fought, then filled) or over a drop, at most one
 * held (z1n-s5: water and air round three sides, nothing to place against; zombies in the fourth). Against shooters
 * (`shots`): two sides at least.
 */
function wallsCanGoUp(bot: Bot, against: "melee" | "shots"): boolean {
  const plan = wallPlanOf(bot);
  if (against === "melee") return plan.canClose;
  return plan.sides.filter((s) => s.state === "closed" || s.state === "fill" || s.state === "held").length >= 2;
}

/**
 * 7d: a way out from `group` that only the water gives: no refuge on dry land (the open flight's own search,
 * reachableCells dry) but one through the water (wayOutCells: down into it, swum across, out on a bank). Its refuge,
 * else null. z1n-s5: on its pillar's top, the waterfall round it down to the cave floor; the zombies at the east.
 */
function wetWayOut(bot: Bot, group: EntityInfo[]): { x: number; y: number; z: number } | null {
  if (group.length === 0) return null;
  const lookup = cellLookupOf(bot);
  const feet = bot.entity.position.floored();
  const here = bot.entity.position;
  const start = landingOf(lookup, { x: feet.x, y: feet.y, z: feet.z });
  if (pickRefuge(reachableCells(lookup, start, 2500, FLIGHT_SEARCH_RADIUS, { dry: true }), { x: here.x, z: here.z }, group)) return null;
  return pickRefuge(wayOutCells(lookup, start), { x: here.x, z: here.z }, group);
}

/** 7h: a break-off up a pillar (pillarUp.ts): the dig, the climb, the hold on top (45 s at most) and the way down. */
const PILLAR_REACTION_MS = 60000;
/** 16o (passageFight.ts): the reaction's limit for the fight of the stuck bot (the fight itself 2 s less). */
const PASSAGE_FIGHT_MS = 14000;
/** 18e (weakNoHarmWalls): the walls' reaction's limit: the walls and their wait (bunker's 40 s and its slack), then the hold. */
const WEAK_WALLS_MS = 45000 + WEAK_HOLD_MAX_MS;

/** 16o: the bot's feet cell (on soul sand or a block's top alike, as pillarUp.ts reads it). */
function feetCellOf(bot: Bot): { x: number; y: number; z: number } {
  const p = bot.entity.position;
  return { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
}

/** 16o: one of the plain melee kind as 6a's corneredBy reads them (the zombie kind: no shooter, no shield-rule mob, no creeper, cube or enderman). */
function plainStriker(bot: Bot, e: EntityInfo): boolean {
  const entity = bot.entities[e.id];
  if (!entity || isDead(bot, entity) || SHOOTERS.has(e.name) || NOT_CHASED.has(e.name) || alwaysFled(e.name) || CUBES.has(e.name) || e.name === "enderman") return false;
  return shieldKind(entity as never) === "plain";
}

/** 16o: a hostile as passageFight.ts reads it (its feet and box), none when the client has no entity for it. */
function stuckMobOf(bot: Bot, e: EntityInfo): StuckMob[] {
  const entity = bot.entities[e.id];
  if (!entity?.position) return [];
  return [{ id: e.id, name: e.name, x: entity.position.x, y: entity.position.y, z: entity.position.z, width: entity.width ?? 0.6, height: entity.height ?? 1.95 }];
}

/** 7h: a flight in a closed place that has not got this far from where it began after FLIGHT_GAIN_MS got nowhere (a dead end). */
const FLIGHT_GAIN = 2.5;
const FLIGHT_GAIN_MS = 1500;
/** 7h: and it ends after this long at most: the pillar is the way out there, the flight only its start. */
const CLOSED_FLIGHT_MS = 8000;

/**
 * 7h: `run` (the low-health flight) stopped where it gets nowhere or has run CLOSED_FLIGHT_MS, so that the pillar
 * after it is not put off under their blows (the server test's low ceiling: a second flight from the hall's dead end,
 * the zombies at it, 12 s of blows, health 9 to 1). What it did.
 */
async function fleeWhileItGains(ctx: ActionContext, run: (ctx: ActionContext) => Promise<string>): Promise<string> {
  const { bot } = ctx;
  const stop = new AbortController();
  const onAbort = (): void => stop.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", onAbort, { once: true });
  const from = bot.entity.position.clone();
  const t0 = Date.now();
  const watch = setInterval(() => {
    const gone = bot.entity.position.distanceTo(from);
    if (Date.now() - t0 >= FLIGHT_GAIN_MS && gone < FLIGHT_GAIN) stop.abort(`it got ${gone.toFixed(1)} blocks in ${FLIGHT_GAIN_MS / 1000} s`);
    else if (Date.now() - t0 >= CLOSED_FLIGHT_MS) stop.abort(`${CLOSED_FLIGHT_MS / 1000} s of it`);
  }, 100);
  try {
    return await run({ ...ctx, signal: stop.signal });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return `the flight stopped: ${String(stop.signal.reason ?? (error instanceof Error ? error.message : error))}`;
  } finally {
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", onAbort);
    stopNavigation(bot);
    for (const control of ["forward", "back", "left", "right", "sprint", "jump"] as const) bot.setControlState(control, false);
  }
}

/** 7h: up a pillar out of their reach (pillarUp.ts); where it did not get up, `otherwise` from where it is. */
async function pillarOrElse(ctx: ActionContext, otherwise: (ctx: ActionContext) => Promise<string>): Promise<string> {
  const up = await pillarOutOfReach(ctx);
  return up.up ? up.text : `${up.text}; ${await otherwise(ctx)}`;
}

/**
 * 7h: the way out of the reach of what strikes at hand where the walls cannot go up or a mob holds a cell of theirs
 * (`walls`, the bot's wallPlanOf), its words and its run, else null. In a one-wide passage (walled at head height on 5
 * of 8 sides) with them on one side only, one side held and a cell back on the other (pillarUp.ts backOffCell): a blow
 * at the front one, that cell back, and the passage closed toward them there, then the walls as the break-off's
 * (z1p-s1's stair: one block closes it). Elsewhere up a pillar where one can go up (pillarPlanOf), `otherwise` where
 * it did not get up.
 */
function outOfReachOf(bot: Bot, walls: WallPlan, hostiles: EntityInfo[], otherwise: (ctx: ActionContext) => Promise<string>): { why: string; react: (ctx: ActionContext) => Promise<string>; way: "back" | "pillar" } | null {
  const held = walls.sides.filter((s) => s.state === "held");
  if (held.length === 1 && walledIn(bot)) {
    const toward = held[0];
    const p = bot.entity.position;
    // Every one within 6 on its side (in front of the bot's middle toward it), none behind.
    const near = hostiles.filter((e) => e.distance <= 6 && !NO_MELEE.has(e.name));
    const front = near.every((e) => (e.position.x - p.x) * toward.dx + (e.position.z - p.z) * toward.dz > 0.2);
    const back = front ? backOffCell(cellLookupOf(bot), walls.feet, toward) : null;
    if (back && carriedWallBlocks(bot) >= 2) {
      const mob = toward.cells.find((c) => c.mob)?.mob ?? near[0]?.name ?? "mob";
      return { why: `the ${mob} in the cell toward them: one cell back (${back.x}, ${back.y}, ${back.z}) and the passage closed toward them there`, react: (ctx) => backOffThenWalls(ctx, toward, back), way: "back" };
    }
  }
  const up = pillarPlanOf(bot);
  return up.ok ? { why: up.why, react: (ctx) => pillarOrElse(ctx, otherwise), way: "pillar" } : null;
}

/** 7h: at most this many tries at each cell toward them after the step back, a blow at a mob in it before each. */
const BACK_TRIES = 3;

/**
 * 7h: a blow at the one at hand, one cell back (backOff), the cells of the side toward them filled there at once, the
 * lowest first, the block in the hand: a mob that is in such a cell already (the server test: the front zombie after the
 * bot down the stair) is thrown out by a blow with it (any hit's knockback) and the block goes in two ticks later (the
 * server moves a mob after the tick's packets: a place in the blow's own tick finds it still there). Then the walls round
 * it as the break-off's (bunker: the rest, the one at hand fought, the meals, the wait).
 */
async function backOffThenWalls(ctx: ActionContext, toward: { dx: number; dz: number }, back: { x: number; y: number; z: number }): Promise<string> {
  // 9m: the back-off and its walls are a deliberate stand (hurtStanding.ts).
  return standingOnPurpose(ctx.bot, "the walls", () => backOffThenWallsNow(ctx, toward, back));
}

async function backOffThenWallsNow(ctx: ActionContext, toward: { dx: number; dz: number }, back: { x: number; y: number; z: number }): Promise<string> {
  const { bot } = ctx;
  // 12n: the walls' blocks (wallBlocks.ts: the pillar's, terracotta, the other full blocks, the planks last), the next
  // kind once one is used up.
  if (!wallBlock(bot)) return `no blocks; ${await bunker(ctx)}`;
  const front = nearbyEntities(bot, { kind: "hostile", maxDistance: 4 }).map((e) => bot.entities[e.id]).find((e) => !!e && entityInReach(bot, e).ok) ?? null;
  const moved = await backOff(ctx, back, front);
  const at = `(${back.x}, ${back.y}, ${back.z})`;
  if (!moved) {
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("pillar", `not back into ${at}: at ${JSON.stringify(roundPos(bot.entity.position))}`);
    return `not back into ${at} (at ${JSON.stringify(roundPos(bot.entity.position))}); ${await bunker(ctx, { wallsFirst: true })}`;
  }
  let shut = 0;
  let blows = 0;
  let lastBlow = front ? Date.now() : 0;
  const refused: string[] = [];
  const inCell = (cell: { x: number; y: number; z: number }): Entity | undefined =>
    Object.values(bot.entities).find((e) => {
      if (e === bot.entity || !e.position || !keepsBlocksOut(e) || isDead(bot, e)) return false;
      const w = (e.width ?? 0.6) / 2;
      return e.position.x + w > cell.x && e.position.x - w < cell.x + 1 && e.position.z + w > cell.z && e.position.z - w < cell.z + 1 && e.position.y < cell.y + 1 && e.position.y + (e.height ?? 1.8) > cell.y;
    });
  const feet = new Vec3(back.x, back.y, back.z);
  for (let n = 0; n < 3 * BACK_TRIES; n++) {
    const side = wallPlanOf(bot, feet).sides.find((s) => s.dx === toward.dx && s.dz === toward.dz);
    const cell = side?.cells.find((c) => c.state !== "wall");
    if (!cell) break;
    if (cell.state !== "fill" && cell.state !== "mob") {
      refused.push(`(${cell.x}, ${cell.y}, ${cell.z}) ${cell.state}`);
      break;
    }
    // 20b2 (wallBlockFor): a block that does not burn where lava sets one alight, kept for the side's lit cells still open.
    const block = wallBlockFor(bot, cell, side?.cells.filter((c) => c.state !== "wall") ?? []);
    if (!block) {
      refused.push("no blocks left");
      break;
    }
    const item = bot.inventory.items().find((i) => i.name === block);
    if (item && bot.heldItem?.name !== block) await bot.equip(item, "hand").catch(() => undefined);
    const mob = inCell(cell);
    if (mob) {
      if (!entityInReach(bot, mob).ok) {
        refused.push(`(${cell.x}, ${cell.y}, ${cell.z}): a ${mob.name} in it out of reach`);
        break;
      }
      const wait = lastBlow + 500 - Date.now();
      if (wait > 0) await sleep(ctx, wait);
      try {
        // 8b: the blow where the eyes look (aim.ts's net sends the look before it).
        const reach = entityInReach(bot, mob);
        if (reach.ok) await bot.lookAt(reach.point, true);
        bot.attack(mob);
        blows += 1;
      } catch {
        // out of reach after all
      }
      lastBlow = Date.now();
      await sleep(ctx, 100);
    }
    const why = await quickPlace(ctx, block, cell);
    if (why === null) {
      shut += 1;
      continue;
    }
    if (refused.length < 3) refused.push(`(${cell.x}, ${cell.y}, ${cell.z}): ${why.slice(0, 100)}`);
    if (n >= BACK_TRIES - 1 && shut === 0) break;
  }
  (bot as unknown as { emit(event: string, data: unknown): void }).emit("pillar", `backed off to ${at}: ${shut} placed toward them, ${blows} blows${refused.length ? `, refused ${refused.join("; ")}` : ""}`);
  return `one cell back to ${at}, ${shut} block${shut === 1 ? "" : "s"} toward them${blows ? ` (${blows} blows at one in the way)` : ""}${refused.length ? ` (refused: ${refused.join("; ")})` : ""}; ${await bunker(ctx, { wallsFirst: true })}`;
}

/**
 * 7h: a closed place the mobs at hand follow the bot through (z1o-s1: a cave of 85 cells, two zombies after it from end
 * to end): the cells it can get to (wayOutCells, as shutInBy) enclosed and fewer than FLIGHT_POCKET, and the hostiles
 * within ATTACKER_RANGE all of the kind a pillar keeps off (PILLAR_PROOF). Its words, else null.
 */
function closedPlaceOf(bot: Bot, hostiles: EntityInfo[]): string | null {
  const near = hostiles.filter((e) => e.distance <= ATTACKER_RANGE && !NO_MELEE.has(e.name) && !LEFT_TO_THE_PROGRAM.has(e.name));
  if (near.length === 0 || !near.every((e) => pillarProof(e.name)) || carriedBlocks(bot) < 2) return null;
  const lookup = cellLookupOf(bot);
  const feet = bot.entity.position.floored();
  const cells = wayOutCells(lookup, landingOf(lookup, { x: feet.x, y: feet.y, z: feet.z }));
  if (!cells.enclosed || cells.length >= FLIGHT_POCKET) return null;
  const names = [...new Set(near.map((e) => e.name))].join(", ");
  return `a closed place of ${cells.length} cells the ${near.length === 1 ? names : `${near.length} ${names}`} follow it through`;
}

/** 7d: a leg of the flight through the water, at most this long. */
const WET_LEG_MS = 6000;

/**
 * 7d: the flight by the way only the water gives (wetWayOut): legs to the refuge safest soonest of the cells
 * wayOutCells finds (down into the water, swum across, out onto a bank: the plugin swims, jump held), no digging or
 * placing (a bridge over the pool took the zombies along in this round's server test), until none is within 14 or
 * 15 s are up. What it did.
 */
async function leaveByWater(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const threats = (): EntityInfo[] => nearbyEntities(bot, { kind: "hostile", maxDistance: FLEE_DISTANCE + 4 }).filter((e) => !LEFT_TO_THE_PROGRAM.has(e.name) && !NIGHT_FLYERS.has(e.name));
  const lookup = cellLookupOf(bot);
  const start = bot.entity.position.clone();
  const deadline = Date.now() + 15000;
  const usual = bot.pathfinder.movements;
  const ruledOut = new Set<string>();
  const legLog: string[] = [];
  let legs = 0;
  try {
    while (Date.now() < deadline && legs < 5) {
      const near = threats().filter((e) => e.distance < SAFE_DISTANCE);
      if (near.length === 0) break;
      const feet = bot.entity.position.floored();
      const here = bot.entity.position;
      const cells = wayOutCells(lookup, landingOf(lookup, { x: feet.x, y: feet.y, z: feet.z }));
      const refuge = pickRefuge(cells, { x: here.x, z: here.z }, near, ruledOut, legs > 0 ? start : undefined);
      if (!refuge) break;
      const from = bot.entity.position.clone();
      const legStart = Date.now();
      let outcome = "there";
      bot.pathfinder.setMovements(flightMovements(usual));
      try {
        await runGoal(ctx, new goals.GoalNear(refuge.x, refuge.y, refuge.z, 1), Math.max(500, Math.min(WET_LEG_MS, deadline - Date.now())), "away through the water");
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        outcome = error instanceof ActionError ? error.code : "error";
        if (error instanceof ActionError && error.code === "unreachable") ruledOut.add(`${refuge.x},${refuge.y},${refuge.z}`);
      }
      const gained = bot.entity.position.distanceTo(from);
      if (gained < LEG_NO_GAIN) ruledOut.add(`${refuge.x},${refuge.y},${refuge.z}`);
      legLog.push(`${Math.round(gained)} in ${((Date.now() - legStart) / 1000).toFixed(1)} s ${outcome}`);
      legs += 1;
    }
  } finally {
    bot.pathfinder.setMovements(usual);
  }
  const left = threats().filter((e) => e.distance < SAFE_DISTANCE);
  const how = `went ${Math.round(bot.entity.position.distanceTo(start))} blocks by the water (${legs} leg${legs === 1 ? "" : "s"}${legLog.length ? `: ${legLog.join(", ")}` : ""})`;
  return left.length === 0 ? `${how}; no hostile within 14 blocks any more` : `${how}; still ${left.length} hostile${left.length === 1 ? "" : "s"} within 14 blocks, nearest ${left[0].name} ${left[0].distance} blocks away`;
}

/** 13h: standing in a nether portal in the Nether while mc.enterPortal refuses the way out (netherExit.ts): its words, else null. */
function portalOutRefused(bot: Bot): string | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !insidePortal(bot)) return null;
  return exitRefusalOf(bot);
}

/** 6a: standing in a nether portal in the overworld without the full set: what is missing, else null. */
function portalWithoutKit(bot: Bot): NetherKitCheck | null {
  if (normalizeDimension(bot.game?.dimension) !== "overworld" || !insidePortal(bot)) return null;
  // 19j: as mc.enterPortal's refusal (netherOut.ts foodAheadNow); 19j2: its gate (netherFirstFood.ts).
  const kit = netherKitCheck(kitViewOf(bot), kitAheadOf(foodAheadNow(bot)), netherFoodGateOf(bot));
  return kit.missing.length > 0 ? kit : null;
}

/**
 * 6a: a hit by something other than a player (another bot of a team): a mob, or an entity the client does not know.
 * pvp1 (playerFoe.ts): a real player the body treats as a foe now strikes as a mob does: its hits cut a meal and the hold
 * to heal up, and are watched when no reflex answers them (the server test: at 5 health the bot stood healing while the
 * foe beside it struck on, a player's hit being nobody's). Never with the watch off, and never a player who is no foe.
 */
function isMob(bot: Bot, id: number): boolean {
  const e = bot.entities[id];
  return !e || (e.type as string) !== "player" || isPlayerFoe(bot, e);
}

/** By the server's rule, from the blocks round the box (5z: the client's flag was left over after a respawn). */
function inLava(bot: Bot): boolean {
  return inLavaNow(bot);
}

/** A solid block above the head, not counting leaves (a tree on open ground) or barriers (test arenas). */
function underRoof(bot: Bot): boolean {
  const head = bot.entity.position.offset(0, 1.62, 0).floored();
  for (let dy = 1; dy <= ROOF_SEARCH; dy++) {
    const block = bot.blockAt(head.offset(0, dy, 0));
    if (!block) return false;
    if (block.boundingBox === "block" && !block.name.endsWith("_leaves") && block.name !== "barrier") return true;
  }
  return false;
}

/**
 * 10h2 (docs/phases/10h2.md; ghastSand10h.itest's bridge, z9w-s3's end of a bridge one block wide over the lava sea, the ghast
 * 56 off firing every 3 s): a quiet chore under a ghast's shot gives way where its burst takes the stand as 10h's hit back
 * reads it (ghastHitBack.ts burstTakesTheStand: lava or a deadly drop beside the feet; the floor one layer is blastThreat's
 * and floorGivesWay's already), ghast_away's step or hit back next. On main 14d's arrows made of the carried makings
 * (earlyGear.ts arrowsAnywhere) held the bot there 3 s under the first shot: two layers under the feet, and 13z's push
 * reading ended at the chore's own table on the step beside it, so only the hit cut the chore; the burst took the soul soil
 * under the feet, 4 of 4 reps fell. The chore's words, null with none or with blastChoreKnobs.stand off.
 */
function choreUnderStand(bot: Bot): string | null {
  if (!blastChoreKnobs.stand) return null;
  const stand = burstTakesTheStand(bot, null);
  return stand ? `a chore under way where its burst takes the stand: ${stand}` : null;
}

/**
 * 9t2 (docs/phases/9t2.md; ghastDeadEnd9t.itest's turns, z9p-s4's dead end on the lava sea's shore, a ghast 33 off firing every
 * 3 s): a quiet chore under a ghast's shot gives way where no cell aside from the shot's line is clear of fire, lava and drops
 * (ghastDodge.ts asideCells, 9t's dead end: ghastAwayWanted's answer there is the walk out of the ghast's sight, ghast_away).
 * On main 14d's arrows made of the carried makings (earlyGear.ts arrowsAnywhere) started early_gear at the dead end 0.3 s into
 * the drill, its hand held and its window open; the floor holds a burst, no deadly edge lies within 5 from the ghast's side and
 * the lava stream is 2 off (none of 13z's or 10h2's readings), so the chore ran on to the first hit, the bot standing in the
 * ghast's sight, and the bursts there let the lava in. The chore's words, null with a cell aside or blastChoreKnobs.deadEnd off.
 */
function choreAtDeadEnd(bot: Bot, shot: { from: Vec3; dir: Vec3 }): string | null {
  if (!blastChoreKnobs.deadEnd || !bot.entity?.onGround) return null;
  return asideCells(bot, shot).length === 0 ? "a chore under way where no cell aside is clear of fire, lava and drops" : null;
}

/** Solid blocks on all four sides at the feet and the head and one over the head (barriers do not count). */
export function sealedIn(bot: Pick<Bot, "entity" | "blockAt">): boolean {
  const feet = bot.entity.position.floored();
  const solid = (dx: number, dy: number, dz: number): boolean => {
    const block = bot.blockAt(feet.offset(dx, dy, dz));
    return block?.boundingBox === "block" && block.name !== "barrier";
  };
  return solid(0, 2, 0) && [0, 1].every((dy) => solid(1, dy, 0) && solid(-1, dy, 0) && solid(0, dy, 1) && solid(0, dy, -1));
}

/** Standing in a fire block: every tick there sets the bot alight again. */
/** On a magma block, not sneaking: it hurts every second. */
function onMagma(bot: Bot): boolean {
  if (!bot.entity.onGround || bot.getControlState("sneak")) return false;
  // 9h (z7b-s6: hurt by the magma three times with the body's middle over the lava hole beside it, no reflex; "off it"
  // there): the block the body stands on by the game's rule, the one under its middle only when none holds it up.
  return standsOnMagmaFloor((p) => bot.blockAt(p), bot.entity.position) ?? standsOnMagma(bot);
}

/** The block under the feet is magma, sneaking or not (9h: or any block holding the body up). */
function standsOnMagma(bot: Bot): boolean {
  return bot.blockAt(bot.entity.position.offset(0, -0.2, 0).floored())?.name === "magma_block" || magmaHoldsBody((p) => bot.blockAt(p), bot.entity.position);
}

/**
 * 9h: off the magma, "off" only out of a fire too (8w's way out, escapeBurning) and the fire on the body put out with water
 * at hand (lavaEscape.ts putOutFire); alight with none (the Nether), said so.
 */
async function afterMagma(ctx: ActionContext, text: string): Promise<string> {
  const { bot } = ctx;
  let out = text;
  if (inFire(bot)) out += `; ${(await escapeBurning(ctx, false)) ?? "out of the fire"}`;
  if (burningWithWaterAtHand(bot)) out += `; ${await putOutFire(ctx)}`;
  else if (onFire(bot.entity)) out += "; still alight, no water at hand to put it out";
  return out;
}

/** Walled in at head height on 5 or more of the 8 sides: a stand (helpers.blazeStand) or a nook. */
/** A bare bot in the sight of a blaze or a ghast this near takes cover (5l). */
const BARE_SEEN_WITHIN = 24;
/** Plain blocks a break-off walls the bot in with: four sides at the feet and the head. */
const BUNKER_BLOCKS = 6;
/** 17d: after walls for a night too hurt for it that did not close, not again before this (lowNightNow). */
const LOW_NIGHT_AGAIN_MS = 30_000;
/** Health falling fast (FAST_LOSS within FAST_LOSS_MS) among two or more shooters in sight: a break-off at this health already (5l; on real loss only since 5n). */
const CROWD_BREAK_OFF_AT = 16;
/** chk3: the crowd's break-off as read at a tick (Reflexes.crowdBreakOffNow). */
type CrowdBreakOff = { crowd: EntityInfo[]; walking: boolean; lost: number };
/** A break-off waits until the fire is out and health is back to this. */
const BUNKER_HEALTH = 16;
const BUNKER_MS = 40000;
/** 8n: the walls' build, at most this many cells picked (8 cells and 4 bases, a few put off or refused on the way). */
const BUILD_STEPS = 20;
/** 8n: a wall cell's mob is hit out of it (two hits with the block, the owner's way) at most this many rounds. */
const CLEAR_ROUNDS = 5;
/** 8v5: the step back into the walls' cell after a knock out of it takes at most this long (as the walls' start's step to the middle). */
const KNOCK_WALK_MS = 1500;
/** 8v5: the step's last part, this near the middle, sneaking (a walk's run-on past it is 0.1 to 0.2). */
const KNOCK_SNEAK_WITHIN = 0.4;

/** The climb's blocks carried (the pillar's: closedPlaceOf's pillar first); the walls count their own since 12n (wallBlocks.ts carriedWallBlocks). */
function carriedBlocks(bot: Bot): number {
  return bot.inventory.items().filter((i) => CLIMB_BLOCKS.includes(i.name as never)).reduce((n, i) => n + i.count, 0);
}

/** Blocked on all four sides at the feet and the head already (a break-off's walls, a stand's). */
function sealedAround(bot: Bot): boolean {
  const feet = bot.entity.position.floored();
  if ([0, 1].every((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block"))) return true;
  // wall3 (wallsBeside.ts): in its own walls of the flight's no-way end, a side over a drop and the hold's window counted shut.
  return standsInHeldWalls(bot, solidOf(bot));
}

/** A walk back into an earlier break-off's walls takes at most this long (5n). */
const REUSE_WALK_MS = 5000;
/** Before a block's click, a shot coming at the bot is let pass behind the raised shield this long at most (5n). */
const SHOT_WAIT_MS = 1500;
/** A fireball this near, its course not known yet, holds a block's click like one coming at the bot (5n). */
const FRESH_SHOT_WITHIN = 10;
/** A break-off cell walled on this many of its 8 sides is remembered for the next break-off (5n). */
const REMEMBER_WALLS = 6;

/**
 * Breaks off (5l): walls the bot in where it stands, the four sides at the feet and at the head
 * (those towards the shooters first; a cell over a drop or with a mob in it stays open), then eats
 * and waits, the shield up at whatever still comes over the top, until the fire is out and health
 * is back to 16, at most 40 s. A roof cannot be placed from inside (its supports' top faces are
 * above the eyes); a blaze must be nearly overhead to see over two blocks into a one-wide cell.
 * Since 5n (the owner's note on the cobblestone heaps): back into the walls of an earlier break-off
 * within 8 first, when 4 or more of them still stand (only the open sides placed), and the shield up
 * all through it but for each block's click.
 * 10e, `throughFire` (a break-off among many blazes, the crowd one's and the low-health one's, wallFire.ts): no fight at a blaze and no wait for a shot between
 * the blocks, and once they stand a fire in the bot's cells punched out; the reflexes do not cut it for that fire.
 * 13n (z12h-s8: walled in a hole in a lush cave's floor, the cell over the head air under the rock and open to the cave at
 * its height, shot dead through it): with skeletons about, that cell is a wall cell too where a player fills it from
 * inside (walls.ts roofOf: the rock's underside over it, or a block beside it at its height), after the sides.
 * 28b, `heldFight` (the flight's walls at its no-way end, heldCell.ts heldFightKnobs): before each block a striker of the shield
 * rule's kind in the bot's cells, in a cell of the walls or within WALLS_BEYOND is met with the shield fight, HELD_FIGHTS at most.
 */
export async function bunker(ctx: ActionContext, options: { wallsFirst?: boolean; throughFire?: boolean; healFirst?: boolean; endWhenShut?: boolean; heldFight?: boolean } = {}): Promise<string> {
  // 9m: the walls and the hold in them are a deliberate stand (hurtStanding.ts): no reaction is cut for them.
  // 12y (z11w-s6, magmaSneak.ts): on a magma block the bot sneaks while it walls in and waits (no burn), as a player does.
  // 28b part 2 (wallFire.ts wallsGoingUp): the walls marked as under way, for the tick's fire cut in a flight.
  return wallsGoingUp(ctx.bot, () => standingOnPurpose(ctx.bot, "the walls", () => sneakingOnMagma(ctx.bot, () => bunkerNow(ctx, options), wallsSaid(ctx.bot))));
}

/** 12y: a "walls" line for the trace at the bot's cell (magmaSneak.ts's word). */
function wallsSaid(bot: Bot): (text: string) => void {
  return (text) => {
    const p = bot.entity?.position.floored();
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("walls", `at ${p ? `(${p.x}, ${p.y}, ${p.z})` : "?"}: ${text}`);
  };
}

async function bunkerNow(ctx: ActionContext, options: { wallsFirst?: boolean; throughFire?: boolean; healFirst?: boolean; endWhenShut?: boolean; heldFight?: boolean }): Promise<string> {
  const { bot } = ctx;
  // 12n (z11k-s1: 21 planks and 57 terracotta carried, "no blocks to wall in with"): the walls' own blocks (wallBlocks.ts:
  // the pillar's as before, then terracotta, the other full blocks, the planks last), chosen again at each block, the next
  // kind once one is used up.
  if (!wallBlock(bot)) return "no blocks to wall in with";
  const from = bot.health;
  const lookup = (c: Vec3) => bot.blockAt(c);
  const dimension = String(bot.game?.dimension ?? "").replace(/^minecraft:/, "");
  // The shield up while it walls in and waits (5n, the owner's note: in 5l's run J 12 of the last
  // minute's 22 hurts came in a break-off with the shield down; a blocked fireball sets no fire).
  // Down only for a block's click or the sword's swing, as a player's one hand in use at a time;
  // facing the shot that comes, else the nearest shooter in sight.
  // A blaze's fireball whose course is not known yet (its first position update, no velocity: 5j's
  // probe) is taken to come at the bot while it is this near (5n: the server test under fire, a shot
  // already on its way hit at the first block's click, unseen by shotComing).
  const fireballNear = (): Vec3 | null => {
    for (const e of Object.values(bot.entities)) {
      // 20c3 (farBlaze.ts perceivedShotKnobs.vanilla): in the vanilla profile a blaze's fireball only once seen.
      // 20c4 (shotSight.ts shotSightKnobs.ghasts): a ghast's the same.
      if (((e.name === "small_fireball" && fireballPerceived(bot, e)) || (e.name === "fireball" && projectilePerceived(bot, e))) && e.position && e.position.distanceTo(bot.entity.position) <= FRESH_SHOT_WITHIN) return e.position;
    }
    return null;
  };
  const facing = (): Vec3 | null => {
    const shot = shotComing(bot);
    if (shot) return isProjectile(shot) ? shot.position : shot.position.offset(0, (shot.height ?? 1.8) * 0.85, 0);
    const fresh = fireballNear();
    if (fresh) return fresh;
    const eyes = bot.entity.position.offset(0, EYE_HEIGHT, 0);
    let best: Vec3 | null = null;
    let bestDistance = Infinity;
    for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: 16 })) {
      if (!NOT_CHASED.has(e.name) && !SHOOTERS.has(e.name)) continue;
      const at = new Vec3(e.position.x, e.position.y + 1, e.position.z);
      if (e.distance < bestDistance && inSightOf(bot, at, bot.entity.position)) {
        best = at;
        bestDistance = e.distance;
      }
    }
    return best && best.distanceTo(eyes) > 0.5 ? best : null;
  };
  const raise = async (): Promise<void> => {
    if (!shieldInOffHand(bot)) return;
    // 20c3: a blaze's shot heard (farBlaze.ts shotHeard): the shield up, then the turn toward its sound (shield.ts faceShot).
    // 20c4: an arrow's the same (shotSight.ts arrowShotHeard); the turn only where shield.ts heardTurnOnly says so (a blaze's by
    // default, shotSightKnobs.raiseAtBlazeSound off; an arrow's with raiseAtSound off).
    const shot = shotComing(bot);
    if (shot && heardShotFrom(bot, shot)) {
      if (!bot.usingHeldItem && !heardTurnOnly(bot, shot)) bot.activateItem(true);
      await faceShot(bot, shot);
      return;
    }
    const face = facing();
    if (face) await bot.lookAt(face, true);
    if (!bot.usingHeldItem) bot.activateItem(true);
  };
  const lower = (): void => {
    endGuard(bot);
    if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
  };
  // The shield in the off hand first, when one is carried (5r: one quick inventory action; in 5u's
  // withers-closed drill the walls went up with none there, 13 blows with no shield).
  await readyShield(bot).catch(() => false);
  // 22e12 (walls.ts clickWithoutWait, shotWaitKnobs; docs/phases/22e12.md): the walking shooters with a bow or a crossbow within
  // NO_WAIT_WITHIN, in sight and known, their distances; the clicks that went without the wait for a shot so far, and the first's words.
  const drawersNear = (): number[] => {
    const me = bot.entity.position;
    const out: number[] = [];
    for (const e of Object.values(bot.entities)) {
      if (e === bot.entity || !e.position || !WALKING_SHOOTERS.has(e.name ?? "") || isDead(bot, e)) continue;
      const hand = e as unknown as { heldItem?: { name?: string } | null; equipment?: Array<{ name?: string } | null | undefined> };
      const held = hand.heldItem?.name ?? hand.equipment?.[0]?.name ?? "";
      if (held !== "bow" && held !== "crossbow") continue;
      const d = e.position.distanceTo(me);
      if (d <= NO_WAIT_WITHIN && entityInSight(bot, e) && mobKnown(bot, e)) out.push(d);
    }
    return out;
  };
  let unwaited = 0;
  let unwaitedWhy = "";
  // A shot on its way: the shield up facing it until it has passed, then the click.
  const letShotPass = async (): Promise<void> => {
    const until = Date.now() + SHOT_WAIT_MS;
    while (shieldInOffHand(bot) && (shotComing(bot) || fireballNear()) && Date.now() < until) {
      // 22e12: at critical health (8v's wallsAt) among several drawers near no wait: with two or three about one of them is always
      // drawing, and the time goes to the zombie at the open side (22e11's c9 rep 5, 22e10's review rep 4). The click at once, the
      // shield down for it alone (lower(), below) and up again after it (fillAt's raise), as 10e's walls among many blazes.
      const health = bot.health - poisonToCome(bot);
      const drawers = drawersNear();
      if (clickWithoutWait({ health, criticalAt: shooterKnobs.wallsAt, drawers })) {
        unwaited += 1;
        if (!unwaitedWhy) {
          unwaitedWhy = `health ${Math.round(health * 10) / 10}, ${drawers.length} shooters with bows within ${NO_WAIT_WITHIN} in sight`;
          note(`critical health among several drawers (${unwaitedWhy}): no wait for a shot before the clicks`);
        }
        break;
      }
      await raise();
      await sleep(ctx, 50);
    }
    lower();
  };
  // Up from the start when something shoots (5n: the server test under fire, the first fireball hit
  // before the first block went in).
  if (facing()) await raise();
  // 7d: still from a program's walk first, and down on a floor or in the water: the walls round the cell it stands in
  // (z1n-s8 at 15.56: the goTo's sprint ran on into a fall of 6 while the walls were planned round a cell in the air;
  // z1m-s6: down a step from y 23 to 22 in them; no block placed either time).
  // A dig the program's walk left under way (its path down a step) stopped too: in z1m-s6 the floor went from under the
  // bot in its walls.
  stopNavigation(bot);
  if ((bot as unknown as { targetDigBlock?: unknown }).targetDigBlock) bot.stopDigging();
  for (const control of ["forward", "back", "left", "right", "sprint", "jump"] as const) bot.setControlState(control, false);
  const landed = (): boolean => bot.entity.onGround || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true;
  if (!landed()) await waitFor(ctx, landed, 2500, 50);
  // Back into an earlier break-off's walls near by (5n): in 5l's runs every break-off built a new set
  // of up to 8 blocks a few blocks from the last; there only the open sides are placed.
  let back = "";
  if (!sealedAround(bot)) {
    const here = bot.entity.position.floored();
    // 8g (z2e-s8 at 49.06: the flight's walls went back into the old ones by the dungeon's chest, 3 from the spawner, where
    // its skeletons spawned round them): no old walls in a spawner's reach (spawners.ts).
    const old = reusableCell(walledCells(bot).filter((c) => !inSpawnerReach(bot, c)), lookup, here, dimension);
    if (old) {
      const at = `(${old.cell.x}, ${old.cell.y}, ${old.cell.z})`;
      try {
        await runGoal(ctx, new goals.GoalBlock(old.cell.x, old.cell.y, old.cell.z), REUSE_WALK_MS, `back into its walls at ${at}`);
        back = `back into the walls of an earlier break-off ${Math.round(old.distance)} blocks off (${old.walls} of 8 standing); `;
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        back = `not back into its walls at ${at} (${error instanceof Error ? error.message : String(error)}); `;
      } finally {
        stopNavigation(bot);
      }
    }
  }
  let feet = bot.entity.position.floored();
  // 22e11 (streamWalls.ts; docs/phases/22e11.md; 22e10's B14, C9 and R3 in z19c-s3's cave stream): in flowing water over a floor
  // no walk to the middle and no sneak (neither holds against the current: the body ran past the middle and back, the shield
  // faced the walk, the plan came round a cell it had left). A body at or over the downstream edge of its cell is let go on into
  // the next one first, the shield up toward the shooters; the walls round the cell it stands in then, its downstream side's
  // feet cell first (nextCell), so the current holds the body against that block inside its cell.
  const streamLookup: StreamLookup = (p) => bot.blockAt(p);
  const solidAt = (x: number, y: number, z: number): boolean => bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  let stream = streamPushAt(streamLookup, bot.entity.position);
  let downstream: [number, number] | null = null;
  let streamed = "";
  if (stream) {
    const from = bot.entity.position.floored();
    const t0 = Date.now();
    let mark = { t: t0, x: bot.entity.position.x, z: bot.entity.position.z };
    let push: Push | null = stream;
    while (push && atDownstreamEdge(push, bot.entity.position, solidAt) && Date.now() - t0 < STREAM_SETTLE_MS) {
      await raise();
      await sleep(ctx, 50);
      const p = bot.entity.position;
      // Held at the edge (a mob in the next cell, a ledge): no longer waited for.
      if (Date.now() - mark.t >= 200) {
        if ((p.x - mark.x) * push.x + (p.z - mark.z) * push.z < 0.02) break;
        mark = { t: Date.now(), x: p.x, z: p.z };
      }
      // Out of the water (the stream's last cell into a dry one): it glides a little and stands.
      push = streamPushAt(streamLookup, p);
    }
    feet = bot.entity.position.floored();
    const carried = feet.equals(from) ? "" : `, carried on with it from (${from.x}, ${from.y}, ${from.z}) in ${((Date.now() - t0) / 1000).toFixed(2)} s`;
    stream = streamPushAt(streamLookup, bot.entity.position);
    downstream = stream ? downstreamSide(stream, bot.entity.position, solidAt) : null;
    streamed = stream
      ? `in flowing water: no step to the middle${carried}; ${downstream ? `the ${sideName(downstream[0], downstream[1])} side's feet cell first, the current toward it` : "no side downstream open, the current holds it"}`
      : `out of the flowing water${carried}: the walls' start as on dry ground`;
  }
  // To the middle of its cell first: a body over a cell's edge keeps the block from going in there
  // (5l, the server test with a program among five blazes: "4 blocks placed, 4 cells left open",
  // the bot at z .1 of its cell).
  // 7d: the walls round the cell it is in after that (a mob's push, a step down: once more round the new one).
  // 22e11: not in flowing water.
  for (let round = 0; round < (stream ? 0 : 2); round++) {
    const middle = feet.offset(0.5, 0, 0.5);
    const off = (): number => Math.max(Math.abs(bot.entity.position.x - middle.x), Math.abs(bot.entity.position.z - middle.z));
    if (off() > 0.2) {
      stopNavigation(bot);
      const until = Date.now() + 1200;
      while (off() > 0.12 && Date.now() < until) {
        await bot.lookAt(middle.offset(0, bot.entity.height ?? 1.62, 0), true);
        bot.setControlState("forward", true);
        await sleep(ctx, 50);
      }
      bot.setControlState("forward", false);
      await sleep(ctx, 150);
    }
    if (!landed()) await waitFor(ctx, landed, 1500, 50);
    const now = bot.entity.position.floored();
    if (now.equals(feet)) break;
    feet = now;
  }
  // 22e3 (bunkerMiddle.ts; 22e2's question 6): the walk's slide left the box over the cell's edge (z22e's nook: 0.27 off at the
  // plan, three clicks into the cell beside refused as the bot's own body, a side left open): the step to the middle once more at
  // a sneak (20a4's), so the first block finds the body in its cell (and 8v5's step after a knock answers from there).
  let sneaked = "";
  if (!stream && bunkerSneakWanted(bot.entity.position, feet, landed())) {
    const was = offCellMiddle(bot.entity.position, feet);
    const left = await toNookMiddle(ctx, feet);
    sneaked = `to the middle at a sneak before the walls: ${was.toFixed(2)} off it, then ${left.toFixed(2)}`;
  }
  let struck = 0;
  let lastSwing = 0;
  /** What the fights with a mob that strikes came to (5r). */
  const meleeFought: string[] = [];
  // A mob at hand (a blaze hovering in, 0.5 blocks off) is fought first, from where the bot stands:
  // the sword's hit, off the ground near a mob to spare (strike). 5l: in the server test and in
  // the first 5l n3 run a blaze punched the walling-in or waiting bot to death, a hit a second.
  // The shield up while a shot comes and between the swings (5n).
  const fightAtHand = async (maxMs = 4000, skip?: (e: Entity) => boolean): Promise<boolean> => {
    const close = nearbyEntities(bot, { kind: "hostile", maxDistance: 4 }).map((e) => bot.entities[e.id]).find((e) => e && entityInReach(bot, e).ok && !skip?.(e));
    if (!close) return false;
    const weapon = chooseWeapon(bot);
    const held = weapon ? bot.inventory.items().find((i) => i.name === weapon) : undefined;
    if (held && bot.heldItem?.name !== weapon) await bot.equip(held, "hand").catch(() => undefined);
    // 5r: a mob that strikes (a wither skeleton, an angry piglin) by the owner's shield rule: the shield
    // up facing it, the sword right after its blow lands (fightMeleeWithShield). In 5n's first set the
    // walls went up round the bot with a wither skeleton beside it, the shield raised towards the blazes,
    // and its blows killed the bot in them twice; a cell with a mob in it stays open, so it is fought first.
    if (shieldKind(close as never) === "melee" && shieldInOffHand(bot)) {
      lower();
      const fought = await fightMeleeWithShield(ctx, close.id, weapon, Math.max(500, maxMs));
      meleeFought.push(`${close.name}: ${fought.text}`);
      return !fought.killed && !!bot.entities[close.id] && entityInReach(bot, bot.entities[close.id]).ok;
    }
    // 5x: a shot in flight only (no blaze's burst due elsewhere), and between the swings the shield
    // faces the one at hand: a blaze at hand punches (5x's medium level: 9 punches "up", the shield
    // turned to the other blazes' bursts).
    const shot = shotComing(bot, false);
    if (shot && shieldInOffHand(bot)) await raise();
    else if (Date.now() - lastSwing >= 650) {
      lower();
      const reach = entityInReach(bot, close);
      if (reach.ok) await bot.lookAt(reach.point, true);
      if (strike(bot, close)) {
        lastSwing = Date.now();
        struck += 1;
      }
    } else if (Date.now() - lastSwing > 150 && shieldInOffHand(bot)) {
      const reach = entityInReach(bot, close);
      await bot.lookAt(reach.ok ? reach.point : close.position.offset(0, (close.height ?? 1.8) / 2, 0), true);
      if (!bot.usingHeldItem) bot.activateItem(true);
    }
    await sleep(ctx, 50);
    return true;
  };
  // 6x: a meal only with no mob in the sword's reach, and cut when one comes into it (z1m-s6: walled in at health 11
  // with a zombie at hand, the meal first below 12; two meals of 1.6 s, four of its blows, one swing between).
  const mobInReach = (): boolean => nearbyEntities(bot, { kind: "hostile", maxDistance: 4 }).some((e) => !NO_MELEE.has(e.name) && !!bot.entities[e.id] && entityInReach(bot, bot.entities[e.id]).ok);
  let mealsCut = 0;
  // 17j (burnMeal.ts lavaBurnKnobs.first, `healFirst`; the owner's word: "first heal there safely, then fight or flee"):
  // in the walls after the lava, burning, the bar under 20: the meal before the fight at hand and before the next block, not held
  // back nor cut for a mob within reach (the probe: two zombies at the walls held every meal back, burned 9.4 to 0 in them).
  const healNow = (): boolean => !!options.healFirst && bot.food < 20 && !!bot.entity && burningAfterLava(onFire(bot.entity), sinceLavaNow(bot)) && chooseFood(bot) !== null;
  const mealClear = async (food = wallsMealFood(bot), anyway = false): Promise<boolean> => {
    if (!anyway && mobInReach()) return false;
    const meal = new AbortController();
    const onAbort = (): void => meal.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", onAbort, { once: true });
    const watch = setInterval(() => {
      if (!anyway && !meal.signal.aborted && mobInReach()) {
        mealsCut += 1;
        meal.abort("a mob within reach");
      }
    }, 50);
    try {
      await eat({ ...ctx, signal: meal.signal }, food);
      return true;
    } catch {
      return false;
    } finally {
      clearInterval(watch);
      ctx.signal.removeEventListener("abort", onAbort);
    }
  };
  // old3b (bruteWalls.ts sideMobs): and toward a brute (its blows reach a cell of the walls before the block is in).
  const shooters = [...nearbyEntities(bot, { kind: "hostile", maxDistance: 20 }).filter((e) => NOT_CHASED.has(e.name) || SHOOTERS.has(e.name)), ...sideMobs(nearbyEntities(bot, { kind: "hostile", maxDistance: 16 }))];
  const towards = (dx: number, dz: number): number => -shooters.reduce((n, e) => n + (dx * (e.position.x - feet.x - 0.5) + dz * (e.position.z - feet.z - 0.5)) / Math.max(1, e.distance), 0);
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].sort((a, b) => towards(a[0], a[1]) - towards(b[0], b[1]));
  let placed = 0;
  let open = 0;
  // 7d: the plan of the walls (walls.ts): only cells a player could fill from here are tried (a block it may replace,
  // no mob's box in it, a solid face beside it in sight, or the cell under it placed first); a cell a mob holds is
  // filled once it is out (killed, or knocked out by the sword); the rest are said as they are. z1n-s5: 6 of 8 cells
  // with nothing to place against and 2 with zombies in them, 8 tries, "walled in where it stood (0 blocks placed)".
  // 27b: new walls, every helper under an edge to try again.
  edgeGivenUpOf(bot).clear();
  const plan0 = wallPlanOf(bot, feet);
  // 27b (walls.ts edgeSidesOrdered, edgeWallKnobs.order): a side over a drop with its helper under the edge after the others (the
  // box closed round the bot before it leans out), the rest in their order.
  sides.splice(0, sides.length, ...edgeSidesOrdered(sides as Array<[number, number]>, plan0));
  const at = `(${feet.x}, ${feet.y}, ${feet.z})`;
  const refusals: Array<{ cell: Vec3; text: string }> = [];
  const note = (what: string): void => void (bot as unknown as { emit(event: string, data: unknown): void }).emit("walls", `at ${at}: ${what}`);
  if (sneaked) note(sneaked);
  if (streamed) note(streamed);
  note(`plan: ${plan0.toFill} to place, ${plan0.held} held, ${plan0.canClose ? "can close" : "cannot close"}; ${plan0.why}`);
  if (plan0.toFill === 0 && plan0.held === 0 && plan0.sides.some((s) => s.state === "open")) {
    lower();
    return `${back}no walls could go up where it stood (${plan0.why})`;
  }
  const tries = new Map<string, number>();
  /** 7d: down a block in its walls (a floor gone, a step), landed: the walls round the cell it stands in now. */
  const follow = (): void => {
    const now = bot.entity.position.floored();
    if (now.y !== feet.y && now.x === feet.x && now.z === feet.z && landed()) feet = now;
  };
  /**
   * 8v5 (walls.ts knockStepOf, knockKnobs; docs/phases/8v5.md, the owner's Q189): a hit's knock-back out of the walls' cell while
   * they go up. 8v2: an arrow at a click pushed the bot one cell over, into a cell of the walls; every click there was refused
   * ("where the bot's own body is") and the walls ended on 3 of 4 sides with the bot beside them. Landed, back to the middle of
   * its cell (`back`), or the walls planned anew round the cell it is in and to the middle of that (`anew`), the shield down for
   * the step; walked, the last of it sneaking (nightBelow.ts toMiddle's way: the knock drill's first rep, walked as the walls'
   * start walks, ran 0.2 past the middle and stood over the cell's edge). Only once it has stood in its cell since the last step
   * (a knock, not a start that did not get there), or since a step that a hit cut on the way (the knock drill's `back` rep 5: an
   * arrow in the step pushed it into the north cell, the step ended there, no answer after it, dead 2.8 s on). At most KNOCK_STEPS
   * in one walls. Whether it stepped.
   */
  let knocks = 0;
  let centred = false;
  const knockedOut = async (): Promise<boolean> => {
    if (knockKnobs.answer === "off" || knocks >= KNOCK_STEPS || !bot.entity) return false;
    const offMiddle = (): number => Math.max(Math.abs(bot.entity.position.x - (feet.x + 0.5)), Math.abs(bot.entity.position.z - (feet.z + 0.5)));
    // 22e12 (walls.ts withinKnockOff, knockSlackKnobs): within KNOCK_OFF and the floats' slack: a body pressed against a block
    // beside its cell (0.2000000000007 off at the cave's east rock) is centred, not knocked out.
    if (withinKnockOff(offMiddle())) {
      centred = true;
      return false;
    }
    // 22e11 (streamWalls.ts): walls begun in flowing water, the body carried by the current into the cell beside (its downstream
    // block refused for a mob's box at the cell's edge, or not in yet): the walls planned anew round the cell it is in now, no
    // step back against the current (the start's rule: round the cell it stands in).
    if (stream) {
      if (!landed()) return false;
      const carried = knockStepOf(feet, bot.entity.position, "anew");
      if (!carried?.anew) return false;
      knocks += 1;
      const was = `(${feet.x}, ${feet.y}, ${feet.z})`;
      feet = new Vec3(carried.feet.x, carried.feet.y, carried.feet.z);
      stream = streamPushAt(streamLookup, bot.entity.position);
      downstream = stream ? downstreamSide(stream, bot.entity.position, solidAt) : null;
      centred = true;
      const there = downstream ? `, in flowing water still: the ${sideName(downstream[0], downstream[1])} side's feet cell first` : stream ? ", in flowing water still" : "";
      note(`carried by the current out of ${was}: the walls planned anew round (${feet.x}, ${feet.y}, ${feet.z})${there}: plan: ${wallPlanOf(bot, feet).toFill} to place`);
      await raise();
      return true;
    }
    if (!centred) return false;
    if (!landed()) await waitFor(ctx, landed, 1500, 50);
    // wall3 (walls.ts knockStepOf's `near`): the cell it is in or the nearest it can stand in, never one a mob's box is in.
    const knockCells: KnockCells = {
      stands: (c) => standsIn((x, y, z) => bot.blockAt(new Vec3(x, y, z)), c),
      held: (c) => !!mobAt(new Vec3(c.x, c.y, c.z)) || !!mobAt(new Vec3(c.x, c.y + 1, c.z))
    };
    const step = landed() ? knockStepOf(feet, bot.entity.position, knockKnobs.answer, knockCells) : null;
    if (!step) return false;
    knocks += 1;
    const was = `(${step.from.x}, ${step.from.y}, ${step.from.z})`;
    if (step.anew) feet = new Vec3(step.feet.x, step.feet.y, step.feet.z);
    lower();
    stopNavigation(bot);
    const middle = feet.offset(0.5, 0, 0.5);
    const until = Date.now() + KNOCK_WALK_MS;
    const health0 = bot.health;
    try {
      while (offMiddle() > 0.12 && Date.now() < until) {
        await bot.lookAt(middle.offset(0, bot.entity.height ?? 1.62, 0), true);
        bot.setControlState("sneak", offMiddle() < KNOCK_SNEAK_WITHIN);
        bot.setControlState("forward", true);
        await sleep(ctx, 25);
      }
    } finally {
      bot.setControlState("forward", false);
      bot.setControlState("sneak", false);
    }
    await sleep(ctx, 100);
    if (!landed()) await waitFor(ctx, landed, 1500, 50);
    const now = bot.entity.position.floored();
    const there = now.equals(feet) && withinKnockOff(offMiddle());
    // In its cell again, or a hit on the way (a new knock): a later knock out of it is answered (and a body still over the edge
    // stepped to the middle once more).
    const hitOnTheWay = bot.health < health0;
    centred = now.equals(feet) || hitOnTheWay;
    const round = step.anew ? `the walls planned anew round (${feet.x}, ${feet.y}, ${feet.z}): plan: ${wallPlanOf(bot, feet).toFill} to place` : "back into its cell";
    note(`knocked out of its cell to ${was}: ${round}${there ? "" : ` (not in the middle after the step: at (${now.x}, ${now.y}, ${now.z}))`}`);
    await raise();
    return true;
  };
  /** The side's next cell to fill now, in order (a base, the feet, the head), or null. */
  const nextOf = (side: WallPlan["sides"][number]): Vec3 | null => {
    for (const c of side.cells) {
      if (c.state === "wall") continue;
      if (c.state !== "fill") return null;
      const below = side.cells.find((b) => b.level === c.level - 1);
      if (!c.own && !(below && below.state === "wall")) return null;
      if ((tries.get(`${c.x},${c.y},${c.z}`) ?? 0) >= 3) return null;
      return new Vec3(c.x, c.y, c.z);
    }
    return null;
  };
  /**
   * 8n (z4d-s4, 25.86 min: "placing cobblestone at (-17417, -46, 8173) had no effect"; the round's server test: a
   * skeleton's box in that cell at the click): a mob whose box is in `cell` now, `margin` round it, else undefined. The
   * server refuses a block there; `place()` waits 2 s for it with the shield down. After a refused click the margin is
   * the client's lag on a mob's position (the server had one in the cell the client saw just beside it).
   */
  const mobAt = (cell: Vec3, margin = 0): Entity | undefined =>
    Object.values(bot.entities).find((e) => e !== bot.entity && !!e.position && keepsBlocksOut(e) && !isDead(bot, e) && inCell(boxOf(e.position, (e.width ?? 0.6) + 2 * margin, e.height ?? 1.8), cell.x, cell.y, cell.z));
  /**
   * 28b (heldCell.ts heldFightFoe, `heldFight`; z28f: three wither skeletons in the walls' cells and the bot's own after a knock, the
   * cells struck with the block, the shield down): a striker of the shield rule's kind there, or at hand within WALLS_BEYOND, met
   * with the shield fight before the next block. Whether one was.
   */
  let heldFights = 0;
  /** 28b part 2 (wallFire.ts flightFireKnobs): the walls of a flight (the reflexes' RUNNING), a fire in them punched out. */
  const flightFire = (): boolean => flightFireKnobs.punch && RUNNING.has(reactingOf(bot) ?? "");
  const heldFought = async (): Promise<boolean> => {
    if (!options.heldFight || !bot.entity) return false;
    const here = bot.entity.position;
    const open = wallPlanOf(bot, feet).sides.flatMap((side) => side.cells.filter((c) => c.state !== "wall"));
    const foes = nearbyEntities(bot, { kind: "hostile", maxDistance: 4 }).flatMap((info) => {
      const e = bot.entities[info.id];
      if (!e?.position || isDead(bot, e)) return [];
      const box = boxOf(e.position, e.width ?? 0.6, e.height ?? 1.8);
      const distance = e.position.distanceTo(here);
      const place: HeldPlace | null = inCell(box, feet.x, feet.y, feet.z) || inCell(box, feet.x, feet.y + 1, feet.z) ? "own" : open.some((c) => inCell(box, c.x, c.y, c.z)) ? "cell" : distance <= WALLS_BEYOND && entityInReach(bot, e).ok ? "near" : null;
      return [{ e, kind: shieldKind(e as never), spare: spareInCell(bot, e), place, distance }];
    });
    const foe = heldFightFoe(foes, { shield: shieldInOffHand(bot), fights: heldFights });
    if (!foe) return false;
    heldFights += 1;
    lower();
    const fought = await fightMeleeWithShield(ctx, foe.e.id, chooseWeapon(bot), HELD_FIGHT_MS);
    meleeFought.push(`${foe.e.name}: ${fought.text}`);
    note(`a ${foe.e.name} ${foe.place === "own" ? "in its own cell" : foe.place === "cell" ? "in a cell of the walls" : `at hand ${foe.distance.toFixed(1)} off`}: the shield fight before the next block (${heldFights} of ${HELD_FIGHTS}): ${fought.text}`);
    return true;
  };
  /** 8n: the side's next cell when a mob stands in it (the plan's "mob", a face to place against once it is out), or null. */
  const heldOf = (side: WallPlan["sides"][number]): Vec3 | null => {
    for (const c of side.cells) {
      if (c.state === "wall") continue;
      if (c.state !== "mob" || !c.supported) return null;
      const below = side.cells.find((b) => b.level === c.level - 1);
      if (!c.own && !(below && below.state === "wall")) return null;
      if ((tries.get(`${c.x},${c.y},${c.z}`) ?? 0) >= 3) return null;
      return new Vec3(c.x, c.y, c.z);
    }
    return null;
  };
  /**
   * 8n, the owner's way (2026-11-23): a mob in the cell gets two hits with the block itself in the hand (no swap to the
   * sword: any hit knocks a mob back, away from the bot and out of the wall cell), then the block goes in. At what is in
   * reach and sight only. The second hit once the game's half-second after a hit is over (one within it moves nothing),
   * and only if the first did not move the mob out. Whether the cell is free then. At most CLEAR_ROUNDS rounds a cell.
   */
  const cleared = new Map<string, number>();
  /** 20b2: the walls' cells still open (no wall yet), for the lit ones the wall block choice keeps blocks that do not burn for. */
  const openCells = (): Array<{ x: number; y: number; z: number }> => wallPlanOf(bot, feet).sides.flatMap((s) => s.cells.filter((c) => c.state !== "wall"));
  /**
   * 26c (spareCell.ts, docs/phases/26c.md): a calm mob to spare in the cell (z26c: a zombified piglin in the east cell, struck with
   * the netherrack, its group on the bot within the second) is not hit out of it: the cell held while it stands there, filled once it
   * is out. Said once a cell.
   */
  const spared = new Set<string>();
  const leftAlone = (cell: Vec3, mob: Entity): boolean => {
    if (!spareInCell(bot, mob)) return false;
    const key = cell.toString();
    if (!spared.has(key)) {
      spared.add(key);
      note(`a calm ${mob.name} in the cell (${cell.x}, ${cell.y}, ${cell.z}): not struck out of it (a mob to spare), the cell filled once it is out`);
    }
    return true;
  };
  /** A cell free now, or one whose mob the hits can still reach (26c: and may strike). */
  const clearable = (cell: Vec3): boolean => {
    const mob = mobAt(cell);
    return !mob || (!leftAlone(cell, mob) && (cleared.get(cell.toString()) ?? 0) < CLEAR_ROUNDS && entityInReach(bot, mob).ok);
  };
  /** 10m4: when clearCell last took the sword into the hand (its charge starts there). */
  let swordArmed = 0;
  const clearCell = async (cell: Vec3, margin = 0): Promise<boolean> => {
    const key = cell.toString();
    const first = mobAt(cell, margin);
    if (!first) return true;
    // 26c: a calm mob to spare is not hit out of the cell (no round counted for it).
    if (leftAlone(cell, first)) return false;
    // 28b (`heldFight`): a striker of the shield rule's kind in the cell is the shield fight's before the next block (heldFought), not
    // the block's hits with the shield down (the drill's first fix rep: three blows taken in the clicks and hits before its first fight).
    if (options.heldFight && heldFightFoe([{ kind: shieldKind(first as never), spare: false, place: "cell", distance: 0 }], { shield: shieldInOffHand(bot), fights: heldFights })) return false;
    if ((cleared.get(key) ?? 0) >= CLEAR_ROUNDS) return false;
    const round = (cleared.get(key) ?? 0) + 1;
    cleared.set(key, round);
    for (let hit = 0; hit < 2; hit++) {
      const mob = mobAt(cell, margin);
      if (!mob) return true;
      // 26c: a calm mob to spare is not hit out of the cell.
      if (leftAlone(cell, mob)) return false;
      const reach = entityInReach(bot, mob);
      if (!reach.ok) return false;
      // 10m4 (walls.ts clearWithWeapon, the owner's 190): a zombie's kind still in the cell after the first round's two hits with
      // the block: the next rounds with the sword (it came back into the cell at once; the block's hits only pushed it). Off by
      // default: measured no faster on the place (a second zombie steps in as the first falls).
      const weapon = chooseWeapon(bot);
      const striker = plainStriker(bot, { id: mob.id, name: mob.name ?? "" } as EntityInfo);
      // 22e (heldCell.ts heldFirst, the owner's "strike it out first"): with the sword from the first round.
      // 22e10 (heldCell.ts shooterCellKnobs.sword; docs/phases/22e10.md): a walking shooter in the cell too, at its turn in the walls'
      // order (the block's hits left the skeleton in its cell for seconds, a block off the bot; the sword's moved it out).
      const shooter = WALKING_SHOOTERS.has(mob.name ?? "");
      const sword = clearWithWeapon({ round, striker, weapon: weapon !== null }) || strikeOutWith({ round, striker, weapon: weapon !== null }) || shooterOutWith({ round, shooter, weapon: weapon !== null });
      const held = sword ? weapon : wallBlockFor(bot, cell, openCells());
      const item = held ? bot.inventory.items().find((i) => i.name === held) : undefined;
      if (item && bot.heldItem?.name !== held) {
        await bot.equip(item, "hand").catch(() => undefined);
        if (sword) swordArmed = Date.now();
      }
      if (sword) {
        // 10m4: each strike at the sword's full charge (combat.ts cooldownMs since it came into the hand or the walls' last
        // swing), the shield up toward the mob between as the hold's fightAtHand has it (5n): struck at the block hits' pace
        // (0.2 to 0.6 s apart, in the zombie's hurt time or the charge's start) eight hits left it alive in the probe.
        const due = Math.max(swordArmed, lastSwing) + cooldownMs(held);
        // 22e10 (heldCell.ts strikeWaits, the owner's skeleton rule): at a shooter, its drawn bow waited out with the shield up, the
        // shield toward the shot that comes (raise: another's arrow too), else the nearest shooter in sight.
        const drawn = (): boolean => shooter && !!bot.entities[mob.id] && drawingAt(bot, (e) => e.id === mob.id) !== null;
        while (strikeWaits({ now: Date.now(), due, shooter, drawn: drawn() }) && mobAt(cell, margin)) {
          const now = bot.entities[mob.id];
          if (now && Date.now() - Math.max(swordArmed, lastSwing) > 150 && shieldInOffHand(bot)) {
            if (shooter && shooterCellKnobs.sword) await raise();
            else {
              const r = entityInReach(bot, now);
              await bot.lookAt(r.ok ? r.point : now.position.offset(0, (now.height ?? 1.8) / 2, 0), true);
              if (!bot.usingHeldItem) bot.activateItem(true);
            }
          }
          await sleep(ctx, 50);
        }
      }
      // 10m4: after the charge's wait the one in the cell now (a second zombie steps in as the first falls back or dies).
      const target = sword ? mobAt(cell, margin) : mob;
      if (!target) {
        lower();
        return true;
      }
      // 26c: the one in the cell after the sword's wait, a calm mob to spare: not hit.
      if (target !== mob && leftAlone(cell, target)) {
        lower();
        return false;
      }
      const at = sword ? entityInReach(bot, target) : reach;
      if (!at.ok) return false;
      lower();
      await bot.lookAt(at.point, true);
      bot.attack(target);
      struck += 1;
      if (sword) lastSwing = Date.now();
      // The server moves a mob after the tick's packets: out a tick or two after the hit, if at all.
      const until = Date.now() + (hit === 0 ? 550 : 150);
      while (Date.now() < until && mobAt(cell, margin)) await sleep(ctx, 50);
    }
    return !mobAt(cell, margin);
  };
  /**
   * One block at `cell`: placed, refused (the server kept it out), or held (a mob in it that the hits did not move). A
   * mob in the cell at the click's moment (it stepped in since the plan: the moment at hand, the shot let pass) gets the
   * two hits first; a click that took nothing, with a mob at the cell, the two hits and the click once more (8n).
   */
  /** 27b: the columns of the sides whose helper under the edge these walls clicked (their cells clicked from the cell only). */
  const edgeColumns = new Set<string>();
  const fillAt = async (cell: Vec3): Promise<"placed" | "refused" | "held"> => {
    letGoOfJump(bot);
    // 10e: among many blazes no wait for a shot to pass before the click (with ten about one is always on its way: up to
    // 1.5 s a block, the bot in the fire meanwhile; the round's server test with it: 1.4 to 1.8 s a block, 3 of 8 dead;
    // without it: 8 blocks in 1.8 to 2.9 s). The shield is up between the clicks as ever (raise, below).
    // 22e11 (streamWalls.ts): in flowing water the block that holds the body against the current not either: the current carries
    // it out of its cell in about half a second (the drill's c9: 1.5 s waited for a skeleton's drawn bow, the body in the cell
    // beside by then and the walls round an empty one).
    if (!options.throughFire && !isDownstreamCell(feet, downstream, cell)) await letShotPass();
    const key = `${cell.x},${cell.y},${cell.z}`;
    // 27b (walls.ts edgeHelperOf): the helper under a side over a drop, clicked leaning out over the edge (blocks.ts place's
    // leanOver: sneaking out until the side of the block under the feet is in sight, the click, the step back), no walk.
    const edgeSide = wallPlanOf(bot, feet).sides.find((s) => s.cells.some((c) => c.edge && c.x === cell.x && c.y === cell.y && c.z === cell.z));
    const edgeFrom = Date.now();
    if (edgeSide) edgeColumns.add(`${cell.x},${cell.z}`);
    try {
      for (let round = 0; ; round++) {
        if (!(await clearCell(cell))) return "held";
        tries.set(key, (tries.get(key) ?? 0) + 1);
        try {
          // 10u: a vine or a fungus in the cell (no block replaces it in vanilla): one click breaks it, then the block.
          await breakPlantIn(ctx, cell, lower);
          // 20b2 (wallBlocks.ts wallBlockFor, the owner's word): a block that does not burn where lava sets one alight, enough
          // of them kept for the walls' lit cells still open; planks there only when nothing else is carried.
          const block = wallBlockFor(bot, cell, openCells());
          if (!block) return "refused";
          // 13n: the roof from where the bot stands only (its faces are in sight from the cell: roofOf), no walk out of the walls.
          // 25a (walls.ts wallStayKnobs.stay): a side's cell so too (z25d: the walk to a hidden face dug the roof over it and dropped
          // the bot off its pillar among the wither skeletons). 25a2 (wallClickStays, `narrow`): only a side's cell over a drop.
          // 27b: the feet and head cells on a helper under an edge so too (no walk out onto the helper over the drop).
          const stays = wallClickStays((x, y, z) => bot.blockAt(new Vec3(x, y, z)), feet, cell) || edgeColumns.has(`${cell.x},${cell.z}`);
          await place(ctx, block, cell, isRoof(cell) ? { quickRefusal: true, stayPut: true, noLean: true } : edgeSide ? { quickRefusal: true, stayPut: true } : { quickRefusal: true, ...(stays ? { stayPut: true } : {}) });
          placed += 1;
          // 27b: back in the box, to its middle at a sneak (the lean's step back stops within 0.2 of where it stood: the body's box
          // at the side's feet cell then, and the next click there refused as the bot's own body).
          if (edgeSide && offCellMiddle(bot.entity.position, feet) > 0.12) await toNookMiddle(ctx, feet);
          if (edgeSide) note(`a helper under the ${edgeSide.name} edge at (${cell.x}, ${cell.y}, ${cell.z}), leaning out over it (${((Date.now() - edgeFrom) / 1000).toFixed(1)} s; back at ${bot.entity.position.x.toFixed(2)}, ${bot.entity.position.y.toFixed(2)}, ${bot.entity.position.z.toFixed(2)})`);
          return "placed";
        } catch (error) {
          if (ctx.signal.aborted) throw error;
          open += 1;
          if (refusals.length < 3) refusals.push({ cell, text: `(${cell.x}, ${cell.y}, ${cell.z}): ${(error instanceof Error ? error.message : String(error)).slice(0, 120)}` });
          // 27b: a helper under an edge refused EDGE_TRIES times: its side planned over a drop as before.
          if (edgeSide && (tries.get(key) ?? 0) >= EDGE_TRIES && bot.blockAt(cell)?.boundingBox !== "block") {
            edgeGivenUpOf(bot).add(key);
            note(`the helper under the ${edgeSide.name} edge at (${cell.x}, ${cell.y}, ${cell.z}) given up after ${EDGE_TRIES} tries: that side over a drop as before`);
          }
          if (round > 0 || (tries.get(key) ?? 0) >= 3 || bot.blockAt(cell)?.boundingBox === "block" || !mobAt(cell, 0.3) || !(await clearCell(cell, 0.3))) return "refused";
        }
      }
    } finally {
      await raise();
    }
  };
  /**
   * 25a2 (walls.ts offStandOf, wallFallKnobs.answer; docs/phases/25a2.md): landed OFF_STAND_DROP or more under its walls' cell in
   * another column (z25d: dropped off the pillar's top into the corridor beside the wither skeleton, the plan's clicks went on from
   * the floor with the shield down): the plan dropped, its words kept for the reaction's.
   */
  let offStand = "";
  const leftStand = (): boolean => {
    if (!offStand && bot.entity) offStand = offStandOf(feet, bot.entity.position, landed()) ?? "";
    return offStand !== "";
  };
  /** 13n: the roof over the head was a cell of these walls (roofPlanOf: a window there, skeletons about). */
  let roofWanted = false;
  const isRoof = (cell: Vec3): boolean => cell.x === feet.x && cell.z === feet.z && cell.y === feet.y + 2;
  /** 8n: the walls' next cell to try, the sides toward the shooters first: a free one, or one whose mob the hits reach. */
  const nextCell = (skip = ""): Vec3 | null => {
    follow();
    const plan = wallPlanOf(bot, feet);
    // 22e (heldCell.ts heldFirst, the owner's word: never walled in with a mob in a cell; strike it out first): a cell a striker
    // at hand holds before the free ones.
    if (heldCellKnobs.heldFirst) {
      for (const [dx, dz] of sides) {
        const side = plan.sides.find((s) => s.dx === dx && s.dz === dz);
        const cell = side ? heldOf(side) : null;
        const mob = cell ? mobAt(cell) : undefined;
        if (cell && mob && cell.toString() !== skip && clearable(cell) && plainStriker(bot, { id: mob.id, name: mob.name ?? "" } as EntityInfo)) return cell;
      }
    }
    // 22e11 (streamWalls.ts): in flowing water the downstream side's feet cell first (a base under it before it), so the current
    // holds the body against it inside its cell; a cell a mob holds keeps its turn below.
    if (downstream) {
      const [ddx, ddz] = downstream;
      const side = plan.sides.find((s) => s.dx === ddx && s.dz === ddz);
      const cell = side ? nextOf(side) : null;
      if (cell && cell.y <= feet.y && cell.toString() !== skip && clearable(cell) && !mobAt(cell)) return cell;
    }
    for (const [dx, dz] of sides) {
      const side = plan.sides.find((s) => s.dx === dx && s.dz === dz);
      const cell = side ? (nextOf(side) ?? heldOf(side)) : null;
      if (cell && cell.toString() !== skip && clearable(cell)) return cell;
    }
    // 13n: then the cell over the head where it is a window to the side with skeletons about (z12h-s8: shot dead through it).
    const roof = roofPlanOf(bot, feet);
    if (roof) {
      roofWanted = true;
      const cell = new Vec3(roof.x, roof.y, roof.z);
      if ((tries.get(`${cell.x},${cell.y},${cell.z}`) ?? 0) < 3 && cell.toString() !== skip && clearable(cell)) return cell;
    }
    return null;
  };
  /**
   * 13q: with blazes about and nothing to hold a roof, a block on a wall's top in a jump (jumpRoofPlanOf), the roof against
   * its side next (nextCell): the block in hand first, the shield down, the click once the eyes are over the wall's top face.
   * Not with a blaze within JUMP_CLEAR of the jump's path nor with a shot coming or due (jumpHeldBy); at most JUMP_TRIES. Whether a block went in.
   */
  let jumpTries = 0;
  let jumpWhy = "";
  const jumpRoof = async (): Promise<boolean> => {
    if (jumpTries >= JUMP_TRIES || !landed()) return false;
    const step = jumpRoofPlanOf(bot, feet, sides as Array<[number, number]>);
    if (!step) return false;
    roofWanted = true;
    const near = jumpHeldBy(bot, feet);
    if (near) {
      jumpWhy = near;
      return false;
    }
    if (!wallBlock(bot)) return false;
    jumpTries += 1;
    lower();
    try {
      const why = await jumpBlockOnWall(ctx, feet, step);
      if (why) {
        jumpWhy = why;
        return false;
      }
    } finally {
      await raise();
    }
    placed += 1;
    jumpWhy = "";
    note(`a block on the ${step.side} wall's top at (${step.x}, ${step.y}, ${step.z}) in a jump, for the roof`);
    return true;
  };
  /**
   * 27c (walls.ts fenceWallKnobs, the owner's word: a fence standing alone is no wall): the walls' fences that leave their side open
   * (openFencesOf: z27c's east fence at the head, joined south only), each dug out with a carried tool that does it within
   * FENCE_DIG_MS and a block put in its place at once (old3b's replaceStair), once the open cells are filled. Said in the trace.
   */
  const fencesFilled = async (): Promise<void> => {
    const read = (x: number, y: number, z: number): { name: string; props: Record<string, unknown> } | null => {
      const b = bot.blockAt(new Vec3(x, y, z));
      return b ? { name: b.name, props: b.getProperties() as Record<string, unknown> } : null;
    };
    for (const c of openFencesOf(read, feet)) {
      const cell = new Vec3(c.x, c.y, c.z);
      const name = bot.blockAt(cell)?.name ?? "fence";
      if (!partialDigOf(bot, cell, fenceBlock)) {
        note(`the ${name} at (${c.x}, ${c.y}, ${c.z}) leaves its side open: no tool carried digs it within ${FENCE_DIG_MS} ms`);
        continue;
      }
      const r = await replaceStair(ctx, cell, fenceBlock);
      if (r.placed) placed += 1;
      note(`the ${name} at (${c.x}, ${c.y}, ${c.z}) leaves its side open: ${replaceStairText(r)}`);
    }
  };
  /** 7d, in the wait: a cell freed (its mob killed or knocked out of it) filled at once, before the next steps in; 8n: or its mob hit out of it first. */
  const fillFreed = async (): Promise<boolean> => {
    const cell = nextCell();
    return cell ? (await fillAt(cell)) !== "held" : false;
  };
  try {
    // 16v (burnMeal.ts, docs/phases/16v.md; z16a-s1r: the walls first at the rim of the drop to the lava sea, burning at 5.5, 4
    // blocks in 4.5 s and no meal, burned to 0): burning where the fire's hurt to come reaches the health, the meal that heals
    // before the blocks (no mob in the sword's reach: mealClear).
    const burning = onFire(bot.entity);
    if (burning && burnMealWhy({ burning, health: bot.health, food: bot.food, toCome: fireHurtToComeNow(bot, burning), hasFood: chooseFood(bot, false, "saturation") !== null })) {
      lower();
      if (await mealClear(chooseFood(bot, false, "saturation") ?? undefined)) note(`the meal first, burning (${bot.food}/20 after it)`);
    }
    // 8n (the owner, 2026-11-23: walling in "should go fast and leave no gaps"): each block the first cell that takes one
    // now, the sides toward the shooters first, so a cell put off for a mob in it comes first again after every block,
    // not only in the wait; a refused cell after another one.
    let lastRefused = "";
    for (let n = 0; n < BUILD_STEPS; n++) {
      // 25a2 (walls.ts offStandOf): fallen off its stand since the last block: the plan dropped.
      if (leftStand()) break;
      // 8v5: knocked out of its cell since the last block: back into it (or the walls anew round it) first; a click refused for
      // the body in that cell is no refusal to put off then.
      if (await knockedOut()) lastRefused = "";
      // 28b part 2: in a flight's walls a fire in the body's cells punched out before the next block (the tick does not cut them).
      if (flightFire()) await punchOutFireAtFeet(ctx);
      const cell = nextCell(lastRefused);
      if (!cell) break;
      // Up to 4 s at a mob at hand before each block.
      // 8n: where the walls come first (the flight's, the shut-in's: 5r's "a moment at a mob at hand"), no sword between
      // the blocks: a mob is hit only in a cell to fill, with the block in the hand (clearCell; the owner, 2026-11-23).
      // z4d-s4: three hits at a skeleton 2.9 off, in no cell, the sword and the block in turn before the blocks.
      // 10e (z9x-s6: the first break-off's 2.35 s and the second's first 4 s went to the sword at blazes in its wall cells,
      // no block): among many blazes not at a blaze (one in a wall cell gets the owner's two hits with the block, clearCell);
      // another mob at hand (a wither skeleton: 5r) as ever.
      if (!options.wallsFirst) {
        const fightUntil = Date.now() + 4000;
        const blazes = options.throughFire ? (e: Entity): boolean => e.name === "blaze" : undefined;
        while (Date.now() < fightUntil && (await fightAtHand(fightUntil - Date.now(), blazes)));
      }
      // 17j: the meal first once the bar is under 20 while it burns after the lava (healFirst).
      if (healNow()) {
        lower();
        if (await mealClear(undefined, true)) note(`the meal before the next block, burning after the lava (${bot.food}/20 after it)`);
      }
      // 28b: a striker of the shield rule's kind holding the flight's walls: the shield fight first, then the walls read again.
      if (await heldFought()) continue;
      lastRefused = (await fillAt(cell)) === "refused" ? cell.toString() : "";
    }
    // 13q: then, among blazes with nothing to hold a roof, the jump's block and the roof against it.
    if (!leftStand() && (await jumpRoof())) {
      const roof = nextCell();
      if (roof) await fillAt(roof);
    }
    // 27c (walls.ts fenceWallKnobs): then a fence in a wall's cell that leaves its side open dug out and filled.
    if (fenceWallKnobs.dig && !leftStand()) await fencesFilled();
    const until = Date.now() + BUNKER_MS;
    // Out once the fire is out and health is back, or the fire has been out 8 s with no hurt (the
    // body heals slowly at a full bar without saturation; the walls stand for the next time).
    let quietSince = 0;
    let lastHealth = bot.health;
    while (Date.now() < until && !leftStand()) {
      const burning = onFire(bot.entity);
      if (burning || bot.health < lastHealth - 0.01) quietSince = 0;
      else quietSince ||= Date.now();
      lastHealth = bot.health;
      // 8n: not while a cell of the walls is still open that a block or the owner's hits can still close.
      if (!burning && (bot.health >= BUNKER_HEALTH || (quietSince && Date.now() - quietSince >= 8000)) && !nextCell()) break;
      // A mob at the walls or inside them (a blaze hovering in, 0.5 blocks off): fought from where it
      // stands, the sword's hit at once off the ground near a mob to spare (5l: the server test with
      // five blazes, a blaze in the open cell above punched the waiting bot from 11 to 0).
      // 8v5: knocked out of its cell in the wait (a side still open): back into it first.
      if (await knockedOut()) continue;
      // 28b part 2: in a flight's walls a fire in the body's cells punched out, before the walls' end (endWhenShut) too.
      if (flightFire() && (await punchOutFireAtFeet(ctx))) continue;
      // wall3 (wallsBeside.ts, `endWhenShut`: the flight's walls at its no-way end): the walls stand, every side shut or over a
      // drop and no roof still wanted: no wait here, the hold goes on beside the reflexes (noWayEnd).
      if (options.endWhenShut && !nextCell() && wallPlanOf(bot, feet).sides.every((s) => s.state === "closed" || s.state === "drop") && !(roofWanted && roofPlanOf(bot, feet))) break;
      // 7d: a cell freed of its mob first: one block there and that side is shut.
      if (await fillFreed()) continue;
      // 13q: the jump's block for the roof among blazes, once no blaze is near its top.
      if (await jumpRoof()) continue;
      // 10e: the walls among many blazes went up through a fire at the feet (the owner's word): once they stand, it is
      // punched out from inside them (else the bot burns on in it, nothing else puts it out there).
      if (options.throughFire && (await punchOutFireAtFeet(ctx))) continue;
      // 17j: burning after the lava, the meal before the mob at hand (healFirst: heal first, then fight).
      if (healNow()) {
        lower();
        if (await mealClear(undefined, true)) continue;
      }
      // 6x: the mob at hand first (a meal holds the hand 1.6 s, a zombie strikes once a second).
      if (await fightAtHand()) continue;
      // Eaten up to full first: at a full bar the body heals fast (and the fire's hurt with it); below
      // 18 it does not heal at all. The shield lowered for it (one hand in use at a time: with it up the
      // meal did not happen, 5l's second n3 run sat walled in at health 2.5 and food 17 for 3 minutes).
      if (bot.food < 20 && chooseFood(bot) && (bot.health < 12 || bot.food < 18)) {
        lower();
        const ate = await mealClear();
        if (ate) continue;
      }
      // A meal to top up only while nothing shoots at the bot (5n: under fire the shield came down
      // for it, and a fireball hit).
      if (bot.food < 20 && chooseFood(bot) && !facing()) {
        lower();
        await mealClear();
      }
      await raise();
      await sleep(ctx, 250);
    }
  } finally {
    letGoOfJump(bot);
    lower();
  }
  // 25a2: off its stand: the shield up toward the nearest at hand (the owner's rule: never without it where fighting is allowed),
  // and the reaction ends with what happened, the reflexes reading the place anew (no tidy-up, no walls' tally round the old cell).
  if (offStand) {
    const near = bot.entity ? nearbyEntities(bot, { kind: "hostile", maxDistance: 4 }).filter((e) => !!bot.entities[e.id] && !isDead(bot, bot.entities[e.id])).sort((a, b) => a.distance - b.distance)[0] : undefined;
    let shield = "";
    if (near && shieldInOffHand(bot)) {
      const e = bot.entities[near.id];
      await bot.lookAt(e.position.offset(0, (e.height ?? 1.8) * 0.8, 0), true).catch(() => undefined);
      if (!bot.usingHeldItem) bot.activateItem(true);
      shield = `, the shield up toward the ${near.name} ${near.distance} blocks away`;
    }
    note(`${offStand}: the walls given up (${placed} blocks placed)${shield}`);
    return `${back}${offStand}: the walls given up (${placed} blocks placed)${shield}; health ${Math.round(from)} to ${Math.round(bot.health)}`;
  }
  // 7d: what stands, before the tidy-up below digs it back.
  const after = wallPlanOf(bot, feet);
  // Remembered for the next break-off near by (5n).
  if (wallsStanding(lookup, feet) >= REMEMBER_WALLS) noteWalledCell(bot, feet);
  const fire = onFire(bot.entity) ? "still burning" : "the fire out";
  // The walls dug back and picked up when nothing is about any more (5l, the cleanup); else they
  // stand, and the clean_up reflex takes them once it is safe.
  const tidied = notSafeToTidy(bot) === null ? `; ${await tidyUp(ctx)}` : "";
  const melee = meleeFought.length ? `; at hand ${meleeFought.slice(-3).join(", ")}` : "";
  const cut = mealsCut ? `, ${mealsCut} meal${mealsCut === 1 ? "" : "s"} cut for a mob within reach` : "";
  // 7d: "walled in" only when every side is shut (or over a drop no walker comes up); else what stands and what is open.
  const gaps = after.sides.filter((s) => s.state !== "closed" && s.state !== "drop");
  // 13n: and the roof's window shut where it was a cell of these walls.
  const roofLeft = roofWanted ? roofPlanOf(bot, feet) : null;
  // 13q: and among blazes, the cell over the head open with nothing to hold a roof, the jump's block not put (why).
  const jumpLeft = roofWanted && !roofLeft ? jumpRoofPlanOf(bot, feet, sides as Array<[number, number]>) : null;
  const openText = [...gaps.map((g) => `${g.name} ${g.why}`), ...(roofLeft ? [`over the head (${roofLeft.why})`] : []), ...(jumpLeft ? [`over the head (open over it, nothing to hold a roof; the jump's block for one not put${jumpWhy ? `: ${jumpWhy}` : ""})`] : [])].join(", ");
  const walls =
    gaps.length === 0 && !roofLeft && !jumpLeft
      ? `walled in where it stood (${placed} blocks placed)`
      : `walls on ${4 - gaps.length} of 4 sides where it stood (${placed} blocks placed${open ? `, ${open} refused` : ""}; open: ${openText})`;
  // 8n: a refusal said only for a cell still open; one placed on a later try is no gap (z4d-s4's note read as one).
  const stillOpen = refusals.filter((r) => bot.blockAt(r.cell)?.boundingBox !== "block");
  const later = refusals.length - stillOpen.length;
  // 22e12: the clicks that went without the wait for a shot (the trace's note only; the reaction's words are as before).
  const unwaitedText = unwaited ? `; ${unwaited} click${unwaited === 1 ? "" : "s"} without the wait for a shot (${unwaitedWhy} at the first)` : "";
  note(`${walls}${stillOpen.length ? `; refused ${stillOpen.map((r) => r.text).join("; ")}` : ""}${later ? `; ${later} refused click${later === 1 ? "" : "s"} placed on a later try` : ""}${unwaitedText}`);
  return `${back}${walls}${struck ? `, ${struck} hits at a mob at the walls` : ""}${cut}${melee}; ${fire}, health ${Math.round(from)} to ${Math.round(bot.health)}${tidied}`;
}

/**
 * 12h (z11h-s1 at -7.4 s: the walls' meal a raw porkchop at health 6.8 while burning, the bar full after it and no second
 * meal, dead 6 s later; the round's drill: every meal eaten burning was the walls' own, raw porkchops at 2.1 to 9.8): the
 * food the walls' meal names: while burning at 14 or under 12b's meal that heals (ghastPin.ts burningMealWanted: the most
 * saturation carried), else none (eat's own choice, the smallest for the gap, 8z).
 */
export function wallsMealFood(bot: Bot): string | undefined {
  // 17j (burnMeal.ts lavaMealWhy): burning after the lava, the most saturating too (the owner's word), the health falling or not.
  return burningMealWanted(bot) || lavaMealWanted(bot, true) ? (chooseFood(bot, false, "saturation") ?? undefined) : undefined;
}

function walledIn(bot: Bot): boolean {
  const head = bot.entity.position.floored().offset(0, 1, 0);
  let walls = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    if (bot.blockAt(head.offset(dx, 0, dz))?.boundingBox === "block") walls += 1;
  }
  return walls >= 5;
}

/** Fire in a cell next to `cell` (feet or head level, the 8 round it): a body standing there touches it, or soon will. */
function fireBeside(bot: Bot, cell: Vec3): boolean {
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [0, 1]) {
    if (BURNING_BLOCKS.has(bot.blockAt(cell.offset(dx, dy, dz))?.name ?? "")) return true;
  }
  return false;
}

/**
 * A fire block in any cell the bot's body overlaps, as the game counts it (5i: n3 died twice "went
 * up in flames" in soul fire on soul soil that its body touched from the diagonal cell; the feet
 * and head cells of its centre held none, and the reflex never came).
 */
function inFire(bot: Bot): boolean {
  const p = bot.entity.position;
  const half = 0.3;
  for (let x = Math.floor(p.x - half); x <= Math.floor(p.x + half - 1e-6); x++) {
    for (let z = Math.floor(p.z - half); z <= Math.floor(p.z + half - 1e-6); z++) {
      for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.8 - 1e-6); y++) {
        if (BURNING_BLOCKS.has(bot.blockAt(new Vec3(x, y, z))?.name ?? "")) return true;
      }
    }
  }
  return false;
}

function headInWater(bot: Bot): boolean {
  // As the game counts it: water of any block at the eyes (seagrass, kelp, waterlogged blocks,
  // flowing water too), not a bubble column, which gives air.
  return losesAir(bot);
}

/** Directions to try, in degrees off "straight away from the threats", when the way is blocked. */
const FLEE_TURNS = [0, 45, -45, 90, -90, 135, -135];
const FLEE_LEG = 12;
/** A flight is over once no hostile is this close. */
const SAFE_DISTANCE = FLEE_DISTANCE - 2;

/**
 * 8i: a hostile a flight still runs from: within `within` (the flight's SAFE_DISTANCE), or a witch that sees the bot
 * within WITCH_CLEAR (witch.ts: its potions fly 12, it follows what it sees within 16 and throws as it comes; z2g-s3's
 * flight ended 8 off one, in its sight).
 */
function stillNear(bot: Bot, e: EntityInfo, within = SAFE_DISTANCE): boolean {
  if (e.distance < within) return true;
  // 13w: the walking shooter a bare flight runs from: near while it sees the bot within its shots' reach.
  if (bareFlightFrom.get(bot)?.has(e.id) && e.distance < BARE_SHOOTER_RANGE) {
    const shooter = bot.entities[e.id];
    if (shooter?.position && inSightOf(bot, shooter.position.offset(0, (shooter.height ?? 1.8) * 0.85, 0), bot.entity.position)) return true;
  }
  // 16k (wardenFlight.ts, the owner's "Yes, never past it"): a warden that attacks, while the bot is in its sonic boom's reach
  // (15 across, 20 up or down, through walls: 16f's flight ended 14 off it, a boom each 5.1 s).
  if (boomStillNear(bot, e)) return true;
  // mode5 (wardenRun.ts): before a run, one that attacks within RUN_FROM (16k's refuge is looked for from there already).
  if (runExpected(bot) && neverFought(e.name) && e.distance <= RUN_FROM && attacksNow(bot, bot.entities[e.id])) return true;
  if (e.name !== "witch") return false;
  // 9e: one within its follow range walks round the corner after the bot it lost from sight (the server test's "behind":
  // the rest two blocks round a corner, the witch at it 5 s later): out of its sight is not yet away from it.
  if (witchWaysKnobs.round && e.distance < WITCH_SIGHT) return true;
  const entity = bot.entities[e.id];
  return !!entity && witchStillThrows(e, witchSees(bot, entity));
}

/** 8i: the words for those a flight left near: within 14, or a witch farther that still sees the bot. */
function nearWords(left: ReadonlyArray<EntityInfo>): string {
  // 16k: a warden farther still booms (stillNear's boomStillNear).
  if (left.some((e) => e.distance >= SAFE_DISTANCE && e.name === "warden")) return "within 14 blocks or a warden's sonic boom (15 across)";
  return left.some((e) => e.distance >= SAFE_DISTANCE) ? "within 14 blocks or a witch's throw" : "within 14 blocks";
}
/**
 * 9e (z7e-s2: 15.5 to 1 in one flight from the poison at food 17, no regeneration under 18, no meal): between a flight's
 * legs, with a witch's poison on (witchPoisoned: a witch about within 60 s) and the bar under 20, where no witch sees the
 * bot within its follow range (WITCH_SIGHT: one farther does not come at it), a meal of the most saturation where it
 * stands, as a player eats behind rock: a full bar with saturation outheals Poison I. Not with a mob that strikes within
 * AFTER_FLIGHT_NEAR. What it ate, "" for none.
 */
async function mealOutOfWitchSight(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  if (!witchMealWanted(bot)) return "";
  const food = chooseFood(bot, false, "saturation");
  if (!food) return "";
  stopNavigation(bot);
  // A meal that has not gone down in WITCH_MEAL_MS is given up (the flight goes on): the merged run's first "poisoned" rep
  // stood 8 s at a skeleton 2.6 off with the bar at 17 and no meal eaten.
  const meal = new AbortController();
  const onAbort = (): void => meal.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => meal.abort("the meal took too long"), WITCH_MEAL_MS);
  try {
    const ate = await eat({ ...ctx, signal: meal.signal }, food).catch(() => null);
    return ate ? ate.ate : "";
  } finally {
    clearTimeout(timer);
    ctx.signal.removeEventListener("abort", onAbort);
    if (bot.usingHeldItem && !ctx.signal.aborted) bot.deactivateItem();
  }
}

/** 9e: a meal in a flight given up after this (a cooked porkchop takes 1.6 s). */
const WITCH_MEAL_MS = 2500;

/** 9e: mealOutOfWitchSight's conditions (a leg's watch reads them too: the leg is cut for the meal). */
function witchMealWanted(bot: Bot): boolean {
  if (!witchWaysKnobs.round || bot.food >= 20 || bot.usingHeldItem || !witchPoisoned(bot) || !chooseFood(bot, false, "saturation")) return false;
  if (witchesAbout(bot, WITCH_SIGHT).some((w) => w.seen)) return false;
  // No hostile within AFTER_FLIGHT_NEAR, a shooter neither (the merged run's "poisoned": a skeleton 2.6 off).
  return !nearbyEntities(bot, { kind: "hostile", maxDistance: AFTER_FLIGHT_NEAR }).some((e) => !NO_MELEE.has(e.name));
}

/**
 * 20a (flightWay.ts flightDigWanted): the hurts since a flight began at `t0` (19c's count: the health's falls or the blows of mobs
 * the server named, the more of the two, within CAVE_DIG_HITS_MS at most), when they say "into the wall now": a mob that strikes
 * at hand (flightStall.ts mobsAtHand), in the overworld below ground, CAVE_DIG_HITS or more; else 0.
 * "Below ground" for all of 20a's rules is gatherFood.ts undergroundAt (a roof over the head and deep cover or little sky light),
 * not underRoof: in 9u's forest drill (cutFlee9u "group", z9g-s6's spruce forest) a spruce's log 5 over a pit read as a cave's
 * roof, and the dig-in ran there with three zombies at hand.
 */
function hitsOnTheWay(bot: Bot, t0: number): number {
  if (!flightWayKnobs.dig || !bot.entity) return 0;
  const since = Math.min(Date.now() - t0 + 100, CAVE_DIG_HITS_MS);
  const hits = Math.max(hurtsWithin(bot, since), recentHits(bot, since).filter((hit) => isMob(bot, hit.id)).length);
  if (hits < CAVE_DIG_HITS) return 0;
  const strikerNear = mobsAtHand(bot).some((e) => plainStriker(bot, e));
  if (!strikerNear) return 0;
  return flightDigWanted({ overworld: normalizeDimension(bot.game?.dimension) === "overworld", below: undergroundAt(bot), strikerNear, moved: Infinity, hits, least: CAVE_DIG_HITS }) ? hits : 0;
}

/**
 * 21b (healFirst.ts, K1's walls and K2): the roofed walls where they close with no cell held and blocks for them are carried
 * (bunker, walls first), then, still in them and not healed, the low hold in them till HEALED_AT (respawnNight.ts holdLow); null
 * where they cannot close here.
 */
async function lowWallsHere(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  if (!bot.entity || sealedAround(bot) || carriedWallBlocks(bot) < BUNKER_BLOCKS) return null;
  const plan = wallPlanOf(bot);
  if (!plan.canClose || plan.held > 0) return null;
  const built = await bunker(ctx, { wallsFirst: true });
  if (!bot.entity || !sealedAround(bot) || bot.health - poisonToCome(bot) >= HEALED_AT) return built;
  return `${built}; ${await holdLow(ctx, bot.entity.position.floored(), { walls: true })}`;
}

/**
 * 20a (13u's answer in the low-health flight): at the dead end's far end, the walls (bunker), then the low hold in them till
 * healed (holdLow, as 19c's dig-in); what it did.
 */
async function wallsAtDeadEnd(ctx: ActionContext, deadEnd: DeadEnd & { seen?: string }, shields = ""): Promise<string> {
  const { bot } = ctx;
  const built = await bunker(ctx, { wallsFirst: true });
  // 20a2: the walking shooter in sight at the read, and the shield's stops on the way.
  const said = `${deadEndWords(deadEnd)}: at its far end (${deadEnd.end.x}, ${deadEnd.end.y}, ${deadEnd.end.z}), ${deadEnd.end.clear} from them${shields ? `; ${shields}` : ""}: ${built}`;
  if (!bot.entity || !sealedAround(bot) || bot.health - poisonToCome(bot) >= HEALED_AT) return said;
  return `${said}; ${await holdLow(ctx, bot.entity.position.floored(), { walls: true })}`;
}

/** 20a2: a leg's walk cut once `now` holds, `cut` told; as cutWhenHit. */
function cutWhen(ctx: ActionContext, now: () => boolean, cut: () => void, why: string): (walk: (c: ActionContext) => Promise<void>) => Promise<void> {
  return async (walk) => {
    const leg = new AbortController();
    const onAbort = (): void => leg.abort(ctx.signal.reason);
    if (ctx.signal.aborted) leg.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", onAbort, { once: true });
    let done = false;
    const look = setInterval(() => {
      if (!done && now()) {
        done = true;
        cut();
        leg.abort(why);
      }
    }, 50);
    try {
      await walk({ ...ctx, signal: leg.signal });
    } catch (error) {
      if (ctx.signal.aborted || !done) throw error;
    } finally {
      clearInterval(look);
      ctx.signal.removeEventListener("abort", onAbort);
    }
  };
}

/** 20a: a leg's walk cut once `hits` reads more than 0 (hitsOnTheWay), `cut` told the count; as cutForMeal. */
function cutWhenHit(ctx: ActionContext, hits: () => number, cut: (n: number) => void): (walk: (c: ActionContext) => Promise<void>) => Promise<void> {
  return async (walk) => {
    const leg = new AbortController();
    const onAbort = (): void => leg.abort(ctx.signal.reason);
    if (ctx.signal.aborted) leg.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", onAbort, { once: true });
    let done = false;
    const look = setInterval(() => {
      const n = done ? 0 : hits();
      if (n > 0) {
        done = true;
        cut(n);
        leg.abort(`hit ${n} times on the way`);
      }
    }, 50);
    try {
      await walk({ ...ctx, signal: leg.signal });
    } catch (error) {
      if (ctx.signal.aborted || !done) throw error;
    } finally {
      clearInterval(look);
      ctx.signal.removeEventListener("abort", onAbort);
    }
  };
}

/**
 * 9e: a flight's leg cut (ended without an error) for the meal once witchMealWanted holds, after the leg's first second
 * (z7e-s2's flights' legs of 4 to 6 s in the witch's sight at both ends: a meal only at a leg's end came once or never
 * in the server test's "poisoned"). `cut` is called then.
 */
function cutForMeal(ctx: ActionContext, cut: () => void): (walk: (c: ActionContext) => Promise<void>) => Promise<void> {
  return async (walk) => {
    const leg = new AbortController();
    const onAbort = (): void => leg.abort(ctx.signal.reason);
    if (ctx.signal.aborted) leg.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", onAbort, { once: true });
    const t0 = Date.now();
    let done = false;
    const look = setInterval(() => {
      if (!done && Date.now() - t0 >= 1000 && witchMealWanted(ctx.bot)) {
        done = true;
        cut();
        leg.abort("a meal out of a witch's sight");
      }
    }, 100);
    try {
      await walk({ ...ctx, signal: leg.signal });
    } catch (error) {
      if (ctx.signal.aborted || !done) throw error;
    } finally {
      clearInterval(look);
      ctx.signal.removeEventListener("abort", onAbort);
    }
  };
}

/**
 * 9e: the witches a flight's way is weighed against: every one within WITCH_WEIGHED, in the bot's sight or not (z9e-s6:
 * the low-health flight from a zombie, the bot under an overhang out of the witch's sight 19.4 off down the slope, took the
 * way back down the slope past it; its harming came 10 s later, 10.8 to 7.8). Nearest first.
 */
function witchesWeighed(bot: Bot): EntityInfo[] {
  return nearbyEntities(bot, { kind: "hostile", maxDistance: WITCH_WEIGHED, name: "witch" });
}

/** 9e: a witch this near is weighed in a flight's way (witchesWeighed). */
const WITCH_WEIGHED = 24;

/** 10r: the way-on reader of a flight's search (witchWays.ts witchRoomReader), with WITCH10R on and the search's moves read. */
function witchRoomOf(cells: ReturnType<typeof reachableCells>, feet: { x: number; y: number; z: number }, maxNodes: number, maxRadius = FLIGHT_SEARCH_RADIUS): ((c: { x: number; y: number; z: number }) => boolean) | undefined {
  return witchWaysKnobs.out && cells.moves ? witchRoomReader(cells, cells.moves, feet, maxRadius, maxNodes) : undefined;
}

/**
 * 10r: whether a refuge of the plain pick takes the bot back into a witch's throw (pure): past one (pastWitch), or its way
 * (`approach`, reachableCells' least sight over the way) nearer one in its sight than the lesser of WITCH_THROW and now
 * less 1 (pickWitchRefuge's own rule).
 */
export function backIntoWitch(at: { x: number; y: number; z: number }, refuge: { x: number; z: number; approach?: number }, witches: ReadonlyArray<{ x: number; y: number; z: number }>): boolean {
  if (witches.length === 0) return false;
  if (pastWitch(at, refuge, witches)) return true;
  const nowNear = Math.min(...witches.map((w) => Math.hypot(at.x - w.x, at.y - w.y, at.z - w.z)));
  return (refuge.approach ?? Infinity) < Math.min(WITCH_THROW, nowNear - 1);
}

/** 9e: a witch's sight of a cell (witchWays.ts witchesSightOf within WITCH_HIDE_RANGE), each cell read once for a leg's pick. */
function witchSightReader(bot: Bot, witches: ReadonlyArray<{ x: number; y: number; z: number }>): (x: number, y: number, z: number) => number {
  const memo = new Map<string, number>();
  const ray = (from: Vec3, dir: Vec3, range: number): unknown => bot.world.raycast(from, dir, range);
  return (x, y, z) => {
    const key = `${x},${y},${z}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    const d = witchesSightOf(ray, witches, { x, y, z }, WITCH_HIDE_RANGE);
    memo.set(key, d);
    return d;
  };
}

/**
 * 9e: whether there is a way round the witch `id` (and the others in sight): of the dry cells the bot can walk to, one
 * out of their sight (within WITCH_HIDE_RANGE) not reached past one in its throw (witchWays.ts pickWitchRefuge, its
 * `clear`). No such cell: cornered, the way shut, or the witch between the bot and the one way out (the fight's place).
 */
function witchWayRound(bot: Bot, id: number): boolean {
  const witches = witchesAbout(bot).filter((w) => w.seen || w.id === id).map((w) => w.position);
  if (witches.length === 0) return true;
  const lookup: CellLookup = (x, y, z) => {
    const stateId = bot.world.getBlockStateId(new Vec3(x, y, z));
    return stateId === undefined || stateId === null ? null : (bot.registry.blocksByStateId[stateId] as { name: string; boundingBox: string } | undefined);
  };
  const sightAt = witchSightReader(bot, witches);
  const feet = bot.entity.position.floored();
  const here = bot.entity.position;
  const cells = reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, 2500, FLIGHT_SEARCH_RADIUS, { dry: true, sight: sightAt });
  const others = nearbyEntities(bot, { kind: "hostile", maxDistance: FLEE_DISTANCE + 4 }).filter((e) => e.name !== "witch" && !LEFT_TO_THE_PROGRAM.has(e.name) && !NIGHT_FLYERS.has(e.name));
  const refuge = pickWitchRefuge(outsideSpawners(bot, outsideBastions(bot, outsideOutposts(bot, cells))), { x: here.x, y: here.y, z: here.z }, others, witches, (c) => sightAt(c.x, c.y, c.z), undefined, undefined, witchRoomOf(cells, feet, 2500));
  // 10r (z10i-s8): a way round is out of its throw too, and not a dead end it walks into after the bot (a pocket whose one
  // way out is back past it: the witch between the bot and the way out, 9e's own fight).
  if (witchWaysKnobs.out) return !!refuge && refuge.clear && refuge.beyond && refuge.open !== false;
  return !!refuge && refuge.clear;
}

/** Fewer trail points than this is no way back (right after a respawn): flee as in the open. */
const MIN_RETREAT_TRAIL = 8;

/**
 * Runs from every hostile nearby until none is within SAFE_DISTANCE, or the time is up. Heads
 * straight away from them, the nearer ones weighing more, and turns aside when that way is
 * blocked. (An inverted follow goal would be the obvious tool, but its search has no direction
 * and stalls the bot for seconds.) Running from one mob into the next is how an unarmed bot dies
 * at night.
 */

/** 20a: `digIn`, into the wall when the open flight is hit on the way (fleeToRefuge; the low-health flight's). */
type DigIn = (ctx: ActionContext, hits: number) => Promise<string>;

async function flee(ctx: ActionContext, trail: TrailPoint[] | null, rewind: (kept: TrailPoint[]) => void, safe = SAFE_DISTANCE, digIn?: DigIn): Promise<string> {
  const { bot } = ctx;
  // 7j (z1r-s8: the creeper's flight up its own one-wide stair, a bogged 3 to 5 steps behind shooting from below, 14 to
  // 3): every leg of it looks for 7c's seal behind the bot, from walking shooters (sealBehind.ts); those it shuts off
  // are no threat to run from any more; said at the end, and in the reason when the flight is cut (its time, a creeper).
  const seal = flightSeal(bot, () => nearbyEntities(bot, { kind: "hostile", maxDistance: FLEE_DISTANCE + 4 }).filter((e) => !NO_MELEE.has(e.name) && !LEFT_TO_THE_PROGRAM.has(e.name) && !NIGHT_FLYERS.has(e.name)));
  // 7s (z1w-s1: the way back planned whole while a zombie hit the bot from 0.5 off, 6 s standing, dead): every leg
  // watched for standing still with a mob at hand (flightStall.ts); a hit taken standing still is said.
  const stall = new StallWatch(bot).start();
  try {
    const text = await fleeWith(ctx, trail, rewind, seal, stall, safe, digIn);
    return stall.text() ? `${text}; ${stall.text()}` : text;
  } catch (error) {
    if (seal.note && error instanceof Error && !error.message.includes(seal.note)) error.message = `${error.message}; ${seal.note}`;
    if (stall.text() && error instanceof Error) error.message = `${error.message}; ${stall.text()}`;
    throw error;
  } finally {
    stall.stop();
  }
}

/** 9l: `safe`, the flight's end with none this close (SAFE_DISTANCE; the bare night's gain for a pocket: its lead, respawnNight.ts). */
async function fleeWith(ctx: ActionContext, trail: TrailPoint[] | null, rewind: (kept: TrailPoint[]) => void, seal: SealWatch, stall: StallWatch, safe = SAFE_DISTANCE, digIn?: DigIn): Promise<string> {
  const { bot } = ctx;
  const said = (text: string): string => {
    if (!seal.note) return text;
    const behind = seal.shutOff(nearbyEntities(bot, { kind: "hostile", maxDistance: SAFE_DISTANCE })).length;
    return `${behind ? text.replace("no hostile within 14 blocks any more", `none within 14 blocks but ${behind} shut off behind the seal`) : text}; ${seal.note}`;
  };
  // 7s: the way back that stood still with a mob at hand is left for the open flight from here (another way, through or
  // past them, no digging or placing).
  let back = "";
  // 9e (z7e-s2, 78.09: the way back along the trail stood 12 s at 0 blocks, a witch 15.7 to 9.7 off seeing the bot, a
  // skeleton at hand): with a witch in sight at the start, not the way back; the open flight's pick (out of its sight, not
  // past it; witch.ts pickWitchRefuge) has the trail's cells among those it weighs.
  const fromWitch = witchWaysKnobs.round && witchesWeighed(bot).length > 0;
  // 16k (wardenFlight.ts): from a warden that attacks, not the way back either (not weighed by it: 16f's second flights went
  // 3 blocks back along it to 14 off, in its boom's reach); the open flight's pick never past it.
  const fromWarden = wardensWeighed(bot, nearbyEntities(bot, { kind: "hostile", maxDistance: flightWindow(bot, safe) })).length > 0;
  // 17e (caveFlight.ts): under the cave lock the trail's points in an open cave are no way back (back into the cave).
  const caveLock = caveLockAt(ctx);
  const ownWay = trail && caveLock ? trail.filter((p) => caveLock.pass(Math.floor(p.x), Math.floor(p.y + 0.05), Math.floor(p.z))) : trail;
  if (ownWay && ownWay.length >= MIN_RETREAT_TRAIL && !fromWitch && !fromWarden) {
    const backFrom = bot.entity.position.clone();
    // 22e2 (fleeAwayKnobs.plain): the way back under the away rule.
    const text = await retreat(ctx, ownWay, rewind, seal, stall, false, fleeAwayKnobs.plain);
    // 20a (flightWay.ts onwardAfterBack, the owner's word: "just flee somewhere else"): a retreat that got nowhere (z20e-s6:
    // the trail all back toward the zombies, its short leg by direction "no path" at the passage's bend, "went 0 blocks" four
    // times) is not the end: the open flight next, as after a stall.
    if (stall.count === 0 && !onwardAfterBack(bot.entity.position.distanceTo(backFrom), stall.count)) return said(text);
    back = `${text}; then away over open ground: `;
  }
  // 6e: what flies (a phantom) is no direction to run in: on foot the bot never gets away from it.
  const threats = (): EntityInfo[] => seal.notShutOff(nearbyEntities(bot, { kind: "hostile", maxDistance: flightWindow(bot, safe) }).filter((e) => !NIGHT_FLYERS.has(e.name)));
  // 8i: from a witch in sight, longer (it drinks swiftness after a target beyond 11 and follows what it sees within 16).
  const deadline = Date.now() + (threats().some((e) => e.name === "witch" && stillNear(bot, e)) ? WITCH_FLIGHT_MS : 12000);
  // 6e: to dry open ground the bot can walk to, away from them all (the group flight's refuges), not a
  // column 12 off whatever it holds; the way by direction only where no dry refuge is in reach.
  // 10m: the trail's cells the own way for the open flight's pick (out of full gear below ground: fleeToRefuge).
  const open = await fleeToRefuge(ctx, deadline, seal, stall, safe, fromWitch || fromWarden ? null : trail, digIn);
  // 20a: dug into the wall on the way (open.dug): no pillar or walls after it.
  if (open.done) return said(`${back}${open.text}${open.dug ? "" : await outOfReachAfterStalls(ctx, stall)}`);
  // 17e (caveFlight.ts): under the cave lock no leg by direction where no refuge outside an open cave was left: held.
  if (caveLock) {
    caveLock.held();
    // held1 (heldShooter.ts, docs/phases/held1.md): held in a walking shooter's fire with no striker near, not a stand in its line
    // of fire: out of its sight on a way not into the open cave (heldOutOfFire); not in such fire, or no such way taken, the held
    // end's answers as before.
    const fire = await heldOutOfFire(ctx, seal, stall);
    return said(`${back}no way away but into the open cave, out of gear for it: held${fire.text ? `; ${fire.text}` : ""}${fire.acted ? "" : await outOfReachAfterStalls(ctx, stall)}`);
  }
  const dirStart = bot.entity.position.clone();
  let turn = 0;
  // 22e2 (fleeAway.ts legToward, fleeAwayKnobs.plain, the owner's word of 2026-12-07): no leg by direction toward or past a known
  // hostile (none with a warden weighed: 16k's flight as before). `awayEnd`: every turn leads toward them (the no-way end below);
  // `insideTurn`: the next turn the line's (insideThem); `dirLegs`, `towardCuts`: the legs and those cut for a way toward one.
  let awayEnd = "";
  let insideTurn = false;
  let dirLegs = 0;
  let towardCuts = 0;
  for (;;) {
    const near = threats().filter((e) => stillNear(bot, e, safe));
    if (near.length === 0 || Date.now() >= deadline || stall.count >= STALLS_OUT) break;
    // Away from all of them: the sum of unit vectors from each threat to the bot, weighted by closeness.
    let ax = 0;
    let az = 0;
    for (const e of near) {
      const dx = bot.entity.position.x - e.position.x;
      const dz = bot.entity.position.z - e.position.z;
      const length = Math.hypot(dx, dz) || 1;
      const weight = 1 / Math.max(1, e.distance);
      ax += (dx / length) * weight;
      az += (dz / length) * weight;
    }
    const length = Math.hypot(ax, az) || 1;
    const legTo = (t: number): { x: number; z: number } => {
      const angle = (FLEE_TURNS[t % FLEE_TURNS.length] * Math.PI) / 180;
      const dirX = (ax / length) * Math.cos(angle) - (az / length) * Math.sin(angle);
      const dirZ = (ax / length) * Math.sin(angle) + (az / length) * Math.cos(angle);
      return { x: Math.floor(bot.entity.position.x + dirX * FLEE_LEG), z: Math.floor(bot.entity.position.z + dirZ * FLEE_LEG) };
    };
    // 6i: with a drowned about, no leg into the water while one leads over land (waterThreats.ts).
    // 22e2: and none toward a known hostile: of the turns from this one on, the first away from them and not into a drowned's water,
    // else the first away from them; none away, the no-way end (or, among them already, this turn the line's).
    const awayFrom = bot.entity.position.clone();
    const awayMobs: AwayMob[] = fleeAwayKnobs.plain && !fromWarden && !insideTurn ? awayMobsOf(bot) : [];
    insideTurn = false;
    const awayTurn = (t: number): boolean => awayMobs.length === 0 || !legToward(awayFrom, legTo(t), awayMobs);
    let k = 0;
    while (k < FLEE_TURNS.length && !(awayTurn(turn + k) && !legIntoDrownedWater(bot, legTo(turn + k)))) k += 1;
    if (k === FLEE_TURNS.length) {
      k = 0;
      while (k < FLEE_TURNS.length && !awayTurn(turn + k)) k += 1;
    }
    if (k === FLEE_TURNS.length) {
      const strikers = near.filter((e) => !NO_MELEE.has(e.name) && shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile").map((e) => e.distance);
      if (fleeAwayKnobs.inside && insideThem(strikers)) {
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_inside", awayWords(awayFrom, awayMobs));
        insideTurn = true;
        continue;
      }
      awayEnd = `every way on leads toward them (${awayWords(awayFrom, awayMobs)})`;
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_away", awayEnd);
      break;
    }
    turn += k;
    const leg = legTo(turn);
    const goal = new goals.GoalXZ(leg.x, leg.z);
    const from = bot.entity.position.clone();
    // 22e2: the leg's walk keeps off the cells toward them (a copy of the body's rules), its way ahead watched (wayAheadToward).
    const awayBarred = awayMobs.length ? awayBar(awayFrom, awayMobs) : null;
    const dirUsual = bot.pathfinder.movements;
    if (awayBarred) bot.pathfinder.setMovements(awayMovements(copyMovements(dirUsual), awayBarred));
    let wayNow: Array<{ x: number; y: number; z: number }> = [];
    const onPath = (r: { path?: Array<{ x: number; y: number; z: number }> }): void => {
      if (r?.path) wayNow = r.path;
    };
    if (awayBarred) bot.on("path_update" as never, onPath as never);
    let awayLook = 0;
    let towardNow = null as AwayMob | null;
    const aheadToward = (): boolean => {
      if (towardNow || Date.now() - awayLook < AWAY_LOOK_MS || !bot.entity) return false;
      awayLook = Date.now();
      towardNow = wayAheadToward(bot.entity.position, wayNow, awayMobsOf(bot));
      return towardNow !== null;
    };
    const dirWalk = (c: ActionContext): Promise<void> => runGoal(c, goal, Math.max(500, Math.min(4000, deadline - Date.now())), "flee");
    dirLegs += 1;
    try {
      await legWithSeal(ctx, seal, (c) => (awayBarred ? cutWhen(c, aheadToward, () => undefined, "the way ahead leads toward a known hostile")(dirWalk) : dirWalk(c)), stall, "a leg away");
      if (towardNow) towardCuts += 1;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      // Still on the way after the leg's time is fine; no path that way means try another direction.
      if (!(error instanceof ActionError) || error.code !== "timeout") turn += 1;
      // 6e: a leg's time up with the bot where it was is no way either (n0: stuck in the lake by the zombie).
      else if (bot.entity.position.distanceTo(from) < LEG_NO_GAIN) turn += 1;
    } finally {
      if (awayBarred) {
        bot.removeListener("path_update" as never, onPath as never);
        bot.pathfinder.setMovements(dirUsual);
      }
    }
    // 14k3 (witherLegStop): from a wither skeleton, the flight ends at this leg's end for the climb after it.
    if (witherLegStop.get(bot)?.()) break;
  }
  // 22e2 (fleeAway.ts, the owner's word): every turn toward them: fleeGroup's no-way end (the walls, a pillar from wither skeletons,
  // the shield's fight), not the stalls' answer after it.
  if (awayEnd) {
    const went = Math.round(bot.entity.position.distanceTo(dirStart));
    // 22e2: none gone (the owner's word of 2026-12-04, no "0 blocks"): said as no leg away.
    const how = went === 0 ? `no leg by direction away from them${towardCuts ? ` (${towardCuts} cut for a way toward them)` : ""}` : `${dirLegs} leg${dirLegs === 1 ? "" : "s"} by direction${towardCuts ? ` (${towardCuts} cut for a way toward them)` : ""}, ${went} blocks`;
    return said(`${back}${how}; ${await noWayEnd(ctx, () => threats().filter((e) => !NO_MELEE.has(e.name)), awayEnd, true)}`);
  }
  const out = await outOfReachAfterStalls(ctx, stall);
  const left = threats().filter((e) => stillNear(bot, e, safe));
  if (left.length === 0) return said(`${back}no hostile within ${safe} blocks any more${out}`);
  return said(`${back}still ${left.length} hostile${left.length === 1 ? "" : "s"} ${nearWords(left)}, nearest ${left[0].name} ${left[0].distance} blocks away${out}`);
}

/**
 * 7s: a flight that stood still STALLS_OUT times with a mob that strikes still at hand: up a pillar out of their reach
 * (pillarUp.ts: two over their floor, what a zombie cannot climb), else the walls where they close (bunker), else
 * (8y) with a weapon the fight at hand where it stands (stuckFight.ts), else nothing more (the flight's end; the
 * reflexes go on). What it did, "" when it did nothing.
 */
async function outOfReachAfterStalls(ctx: ActionContext, stall: StallWatch): Promise<string> {
  if (stall.count < STALLS_OUT || mobsAtHand(ctx.bot).length === 0) return "";
  const up = await pillarOutOfReach(ctx);
  if (up.up) return `; ${up.text}`;
  const walls = wallPlanOf(ctx.bot);
  if (walls.canClose && carriedWallBlocks(ctx.bot) >= BUNKER_BLOCKS) return `; ${up.text}; ${await bunker(ctx, { wallsFirst: true })}`;
  // 8y (z6c-s3: in a mineshaft's cobwebs, a spider at hand, the webs round it no place for a block): neither, a weapon
  // carried: the mobs at hand fought where it stands with the shield (stuckFight.ts), not the flight's end standing.
  if (!stuckFightWanted({ stalls: stall.count, atHand: mobsAtHand(ctx.bot).length, weapon: chooseWeapon(ctx.bot) })) return `; ${up.text}`;
  const fought = await fightWhereStuck(ctx);
  return `; ${up.text}${fought ? `; ${fought}` : ""}`;
}

/**
 * held1 (heldShooter.ts, docs/phases/held1.md; the coordinator's review of zone1, rep 2: held on a birch's top 7.2 to 7.5 from a
 * pillager, about 25 holds in 53 s, 12 bolts, dead): the open flight held by 17e's cave lock in a walking shooter's fire with no
 * striker near (heldFireOf): legs (HELD_LEGS at most, each REFUGE_LEG_MS) to a cell out of their sight, on the flight's search
 * under the lock's pass (no open cave's cell; the walks under 8u's veto, `ctx` being the lock's) and 22e2's away rule, outside the
 * zones, past none of them and no nearer any (pickOutOfSight; below ground 19c's up rule, on the surface any height). `acted`: it
 * got the bot HELD_WITHIN or more from where it was held; else (no such cell, the legs got nowhere) the held end's answers as before
 * (outOfReachAfterStalls, the callers' heldOutOfCave: 19c's dig-in, 22e2's walls with their roof where blocks are carried).
 * `text` its words, "" when not in such fire (or heldShooterKnobs.sight off).
 */
async function heldOutOfFire(ctx: ActionContext, seal: SealWatch, stall: StallWatch): Promise<{ text: string; acted: boolean }> {
  const { bot } = ctx;
  const lock = caveLockAt(ctx);
  if (!lock || !bot.entity || bot.health <= 0) return { text: "", acted: false };
  let fire = heldFireOf(bot);
  if (fire.length === 0) return { text: "", acted: false };
  const emit = (event: string, data: unknown): void => void (bot as unknown as { emit(event: string, data: unknown): boolean }).emit(event, data);
  const head = `in the fire of ${fireWords(fire)}`;
  const lookup: CellLookup = (x, y, z) => {
    const id = bot.world.getBlockStateId(new Vec3(x, y, z));
    return id === undefined || id === null ? null : (bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined);
  };
  const start = bot.entity.position.clone();
  const usual = bot.pathfinder.movements;
  const ruledOut = new Set<string>();
  const legLog: string[] = [];
  try {
    for (let leg = 0; leg < HELD_LEGS && fire.length > 0; leg++) {
      const feet = bot.entity.position.floored();
      const here = bot.entity.position.clone();
      const shooters = fire.map((s) => s.position);
      const sightAt = witchSightReader(bot, shooters);
      // 22e2: no cell toward a known hostile (the flight's away search), the walk kept to them.
      const awayMobs = fleeAwayKnobs.plain ? awayMobsOf(bot) : [];
      const barred = awayMobs.length ? awayBar(here, awayMobs) : null;
      const pass = barred ? (x: number, y: number, z: number): boolean => lock.pass(x, y, z) && !barred(x, y, z) : lock.pass;
      const cells = reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, 2500, FLIGHT_SEARCH_RADIUS, { dry: true, pass });
      const allowed = outsideSpawners(bot, outsideBastions(bot, outsideOutposts(bot, cells)));
      const spot = pickOutOfSight(allowed, here, shooters, (c) => sightAt(c.x, c.y, c.z), heldUpFrom(undergroundAt(bot), feet.y), ruledOut);
      emit("held_fire", { leg, fire: fire.map((s) => ({ name: s.name, distance: s.distance, sees: s.sees })), cells: cells.length, allowed: allowed.length, spot });
      if (!spot) break;
      const from = bot.entity.position.clone();
      const t0 = Date.now();
      let outcome = "there";
      const m = flightMovements(usual);
      bot.pathfinder.setMovements(barred ? awayMovements(m, barred) : m);
      try {
        await legWithSeal(ctx, seal, (c) => runGoal(c, new goals.GoalNear(spot.x, spot.y, spot.z, 0), REFUGE_LEG_MS, "out of the shooter's sight"), stall, "out of the shooter's sight");
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        outcome = error instanceof ActionError ? error.code : "error";
      } finally {
        stopNavigation(bot);
      }
      const gained = bot.entity.position.distanceTo(from);
      if (gained < LEG_NO_GAIN || outcome !== "there") ruledOut.add(`${spot.x},${spot.y},${spot.z}`);
      legLog.push(`${Math.round(gained)} in ${((Date.now() - t0) / 1000).toFixed(1)} s ${outcome}`);
      fire = heldFireOf(bot);
    }
  } finally {
    bot.pathfinder.setMovements(usual);
  }
  const moved = bot.entity.position.distanceTo(start);
  const ran = legLog.length ? `ran ${Math.round(moved)} blocks out of their sight (${legLog.length} leg${legLog.length === 1 ? "" : "s"}: ${legLog.join(", ")})` : "no cell out of their sight but into the open cave";
  return { text: `${head}: ${ran}${legLog.length && fire.length > 0 ? `, still in it` : ""}`, acted: moved >= HELD_WITHIN };
}

/**
 * 6e: the night's flyers, left out of the open flight's reckoning: running on foot from a phantom gets
 * the bot nowhere (on the line, at the n0 spawn with one over the lake, the flight from it took the bot
 * into the water and back by the zombie; the n0 loop came at 55 minutes, the third night without
 * sleep, and the defend reflex fought a phantom there just before).
 */
const NIGHT_FLYERS = new Set(["phantom", "vex"]);
/** 6e: a leg of a flight that got the bot less far than this got it nowhere. */
const LEG_NO_GAIN = 1.5;
/** 6e: a leg of the open flight to its refuge, at most this long. */
const REFUGE_LEG_MS = 5000;
/**
 * 9m, a server test's hook (flightHang9m.itest "hang"): this many of the open flight's next legs hang, their await not
 * ending and the abort ignored, as z9g-s6's rest waited for the hand, until the test lets them go (releaseHungLegs, at
 * its rep's end: a leg hung for good kept its watchers' timers, and with them the test's process, alive). Always 0 in a
 * run.
 */
export const flightHangKnobs: { legs: number; hung: Array<() => void> } = { legs: 0, hung: [] };

/** 9m: the test's hung legs let go: they end, and the flight that awaited one (cut, its signal aborted) ends with them. */
export function releaseHungLegs(): void {
  for (const resolve of flightHangKnobs.hung.splice(0)) resolve();
}
/** 6e: water costs the open flight's walk this much a step (the plugin's own is 4, nav.ts): round a lake, not through it. */
const FLIGHT_LIQUID_COST = 20;

/**
 * The open flight (6e; flee with no trail: on open ground, or right after a respawn): legs to the cell
 * safest soonest of the dry land the bot can walk to (reachableCells dry, pickRefuge, as the group
 * flight's: away from them all, through or past them when that is the short way), no digging or
 * placing, water dear, until none is within 14 or the time is up. In the coordinator's n0 run on 6a
 * (rev6a R362) the flight by direction alone took the bot 3 blocks from its spawn into the lake
 * beside the zombie, after 15 respawns 15 times. `done` false when no dry refuge was in reach at the
 * start (in the water, or the land round all water): the flight by direction then.
 * 10m (10d's open point 2, z10b-s2's flight into the cave): `own`, the bot's trail; in the overworld below ground out of
 * full gear, the refuges in an open cave are passed over while one on its own way is among them (pickRefuge's ownWay).
 */
async function fleeToRefuge(ctx: ActionContext, deadline: number, seal: SealWatch | null = null, stall: StallWatch | null = null, safe = SAFE_DISTANCE, own: ReadonlyArray<Vec3Like> | null = null, digIn?: DigIn): Promise<{ done: boolean; text: string; dug?: boolean }> {
  const { bot } = ctx;
  const threats = (): EntityInfo[] => {
    const list = nearbyEntities(bot, { kind: "hostile", maxDistance: flightWindow(bot, safe) }).filter((e) => !LEFT_TO_THE_PROGRAM.has(e.name) && !NIGHT_FLYERS.has(e.name));
    return seal ? seal.notShutOff(list) : list;
  };
  const lookup: CellLookup = (x, y, z) => {
    const id = bot.world.getBlockStateId(new Vec3(x, y, z));
    return id === undefined || id === null ? null : (bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined);
  };
  // Right after a respawn the chunks round the spawn may not be in yet: a moment for them first.
  const loaded = (): boolean => [[8, 0], [-8, 0], [0, 8], [0, -8]].every(([dx, dz]) => lookup(Math.floor(bot.entity.position.x) + dx, Math.floor(bot.entity.position.y), Math.floor(bot.entity.position.z) + dz) != null);
  if (!loaded()) await waitFor(ctx, loaded, 1500, 100);
  const start = bot.entity.position.clone();
  const usual = bot.pathfinder.movements;
  const ruledOut = new Set<string>();
  const legLog: string[] = [];
  const ownWay = own && own.length >= MIN_RETREAT_TRAIL && cautionOf(bot).armour !== "full" && normalizeDimension(bot.game?.dimension) === "overworld" && underRoof(bot) ? ownWayOf(lookup, own) : undefined;
  let legs = 0;
  let witchPicks = 0;
  let brutePicks = 0;
  // 16k: the warden's walk (read once a flight), and the legs to a refuge out of its boom's reach or only not by it.
  let wardenWalk: ReturnType<typeof wardenWalkOf> | null = null;
  let wardenBeyond = 0;
  let wardenNotBy = 0;
  const meals: string[] = [];
  // 20a (flightWay.ts): hit on the way with a mob that strikes at hand, in a cave: the leg cut, into the wall (digIn); once a flight.
  const t0 = Date.now();
  let digHit = 0;
  let digTried = false;
  let dugIn = "";
  const hitWay = digIn ? (): number => (digTried ? 0 : hitsOnTheWay(bot, t0)) : null;
  // 20a (flightWay.ts deadEndKind, the owner's "or wall in"): 13u's dead end read here too, in a cave, at each pick till one
  // is found (twice at most): the cells the bot reaches before them closed all round, the one way on back through them; its
  // far end the refuge, the walls there and the hold in them (wallsAtDeadEnd).
  let deadEnd: ReturnType<typeof deadEndOfFlight> = null;
  let deadEndReads = 0;
  // 20a2 (flightWay.ts deadEndShieldStop): the leg to its far end held for the shield at a shot; the stops and their time.
  let endShields = 0;
  let endShieldMs = 0;
  // 22e2 (fleeAway.ts fleeAwayKnobs.plain, the owner's word of 2026-12-07, as 22e's group flight): no refuge, leg or step toward or
  // past a known hostile. `awayEnd`: why the flight went no further (the no-way end after the legs: noWayEnd); `insidePick`: the
  // next pick the line's (fleeAway.ts insideThem); `towardCuts`: the legs cut for a way ahead toward one.
  let awayEnd = "";
  let insidePick = false;
  let towardCuts = 0;
  const strikersOf = (list: EntityInfo[]): number[] => list.filter((e) => !NO_MELEE.has(e.name) && shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile").map((e) => e.distance);
  try {
    while (Date.now() < deadline) {
      const near = threats().filter((e) => stillNear(bot, e, safe));
      if (near.length === 0) break;
      const feet = bot.entity.position.floored();
      const here = bot.entity.position;
      // 9e, the owner's word (witches walked round): with a witch among those it runs from, the cells weighed by its sight,
      // the refuge out of it and not past it (witch.ts pickWitchRefuge); none such, the plain pick (the only way may pass it).
      // 16k (wardenFlight.ts, the owner's "Yes, never past it"): with a warden that attacks among those it runs from, it is weighed
      // first (a witch's or a brute's sight not beside it).
      const wardens = wardensWeighed(bot, near);
      const witchList = witchWaysKnobs.round && wardens.length === 0 ? witchesWeighed(bot).map((e) => e.position) : [];
      // 14g (z13o-s4, z13p-s6; bruteSprint.ts): a brute's sight weighed as a witch's: out of it where there is a way, never
      // past it, no way back by it (it keeps up with the flight; out of its sight it loses the bot).
      const brutes = wardens.length === 0 ? brutesWeighed(near) : [];
      const witches = brutes.length > 0 ? [...witchList, ...brutes] : witchList;
      const sightAt = witches.length ? witchSightReader(bot, witches) : undefined;
      // 16k: the way's `approach` to the warden through the air (it smells and booms through walls).
      const sight = sightAt ?? (wardens.length > 0 ? wardenDistanceReader(wardens) : undefined);
      // 17e (caveFlight.ts): under the cave lock the search passes no open cave's cell (from the bot's own on).
      const lock = caveLockAt(ctx);
      const cells = reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, 2500, FLIGHT_SEARCH_RADIUS, { dry: true, ...(sight ? { sight } : {}), ...(lock ? { pass: lock.pass } : {}) });
      // 22e2 (fleeAway.ts, fleeGroup's away search): the cells reached by ways none of whose cells leads toward a known hostile, read
      // from where the bot stands; the refuges are picked from them, the leg's walk keeps to them. Not with a warden weighed (16k's
      // picks: never past it; its boom goes through walls, so no walls or fight by it): the warden's flight as before.
      const awayFrom = bot.entity.position.clone();
      const awayMobs: AwayMob[] = fleeAwayKnobs.plain && !insidePick && wardens.length === 0 ? awayMobsOf(bot) : [];
      insidePick = false;
      const awayBarred = awayMobs.length ? awayBar(awayFrom, awayMobs) : null;
      const awayPass = awayBarred ? (lock ? (x: number, y: number, z: number): boolean => lock.pass(x, y, z) && !awayBarred(x, y, z) : (x: number, y: number, z: number): boolean => !awayBarred(x, y, z)) : null;
      const awayCells = awayPass ? reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, 2500, FLIGHT_SEARCH_RADIUS, { dry: true, ...(sight ? { sight } : {}), pass: awayPass }) : null;
      const awayKeys = awayCells ? new Set(awayCells.map((c) => `${c.x},${c.y},${c.z}`)) : null;
      const awayOk = (c: { x: number; y: number; z: number }): boolean => !awayKeys || awayKeys.has(`${c.x},${c.y},${c.z}`) || Math.hypot(c.x + 0.5 - awayFrom.x, c.z + 0.5 - awayFrom.z) <= 1.5;
      // 7q: not into a pillager outpost (outpost.ts). 8g: nor into a spawner's reach (spawners.ts). 14e: nor into a bastion (bastion.ts).
      // 16k: the reach of a sculk shrieker a warden is within 24 every way of is no bar to the flight from it (that shrieker cannot
      // warn now: wardenFlight.ts shriekerSilenced); the others' as ever.
      const keepZone = wardens.length > 0 ? (z: Parameters<typeof shriekerSilenced>[0]) => !shriekerSilenced(z, wardens) : undefined;
      const allowedAll = outsideSpawners(bot, outsideBastions(bot, outsideOutposts(bot, cells), keepZone));
      // 22e2: of those, the ones the bot reaches away from every known hostile (the away search's cells, with its steps: the way round).
      const allowed = awayCells ? outsideSpawners(bot, outsideBastions(bot, outsideOutposts(bot, awayCells), keepZone)) : allowedAll;
      // 16k: out of its boom's reach of everywhere it walks (wardenCells: read once a flight, again when it stands off them), not
      // past it, its way out of its reach from where it walks and not closing on where it stands (a second search,
      // wardenWayReader); none such,
      // 15i's pick of the cells not by it (the way's approach to where it stands); none of those, the plain pick at the first leg
      // only (14g's).
      let fromWarden: { x: number; y: number; z: number; approach?: number } | null = null;
      let notByWarden: { x: number; y: number; z: number; approach?: number } | null = null;
      if (wardens.length > 0) {
        const t0 = Date.now();
        if (!wardenWalk || !wardens.every((w) => wardenWalk!.on.has(`${Math.floor(w.x)},${Math.floor(w.z)}`))) wardenWalk = wardenWalkOf(lookup, wardens, { x: feet.x, y: feet.y, z: feet.z });
        const at0 = { x: here.x, y: here.y, z: here.z };
        if (!wardenWalk.truncated) {
          const way = wardenWayReader(walkDistanceReader(wardenWalk.cells), wardens, { x: feet.x, y: feet.y, z: feet.z }, at0);
          const byWalk = reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, 2500, FLIGHT_SEARCH_RADIUS, { dry: true, sight: way });
          const allowedByWalk = outsideSpawners(bot, outsideBastions(bot, outsideOutposts(bot, byWalk), keepZone));
          fromWarden = pickWardenRefuge(allowedByWalk, at0, wardens, boomFreeReader(wardenWalk.cells, wardens), ruledOut);
        }
        // mode5 (wardenRun.ts): no such place and a run to follow: no legs of 7 blocks not by it, the run is the caller's next.
        if (!fromWarden && runExpected(bot)) break;
        if (!fromWarden) notByWarden = pickRefuge(allowed.filter((c) => !byWarden(at0, c, wardens)), { x: here.x, z: here.z }, near, ruledOut, legs > 0 ? start : undefined, ownWay);
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("warden_flight_plan", { walk: wardenWalk.cells.length, truncated: wardenWalk.truncated, ms: Date.now() - t0, refuge: fromWarden ?? notByWarden, beyond: !!fromWarden });
      }
      // 10r: of those out of its throw one with a way on from it first (witchRoomReader: no dead end it walks into after the bot).
      const room = sightAt ? witchRoomOf(cells, feet, 2500) : undefined;
      const others = near.filter((e) => e.name !== "witch");
      const at = { x: here.x, y: here.y, z: here.z };
      let fromWitches = sightAt ? pickWitchRefuge(allowed, at, others, witches, (c) => sightAt(c.x, c.y, c.z), ruledOut, legs > 0 ? start : undefined, room) : null;
      // 10r (z10i-s8's second flight: at the end of a dead end the next leg was the plain pick, back past the witch, and its
      // harming killed the bot 3.7 off it): after the first leg, none on away from where the flight began, one again without
      // that rule (the far side of a dead end, not back to it); none at all, no plain pick past a witch or whose way comes
      // into its throw (or nearer it than now, in it): the legs end here. At the first leg the plain pick as ever: the
      // flight by direction it would leave to stood stuck with the witch 1.6 to 2.7 off (9e's "poisoned", ab9ep).
      if (!fromWitches && sightAt && legs > 0 && witchWaysKnobs.out) fromWitches = pickWitchRefuge(allowed, at, others, witches, (c) => sightAt(c.x, c.y, c.z), ruledOut, undefined, room);
      // 19c (caveFlight.ts caveFlightKnobs.up): under the cave lock never lower than the feet, the higher first.
      const upFrom = lock && caveFlightKnobs.up ? feet.y : undefined;
      if (flightWayKnobs.deadEnd && !deadEnd && deadEndReads < 2 && wardens.length === 0 && witches.length === 0 && normalizeDimension(bot.game?.dimension) === "overworld" && undergroundAt(bot)) {
        deadEnd = deadEndOfFlight(bot, lookup, deadEndGroup(near, (n) => WALKING_SHOOTERS.has(n), (e) => inSightOf(bot, new Vec3(e.position.x, e.position.y + 1, e.position.z), bot.entity.position)));
        if (deadEnd) {
          deadEndReads += 1;
          (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_dead_end", deadEnd);
        }
      }
      // 22e2: the dead end's far end only where the way there is away from them (else read again at the next pick, as fleeGroup's);
      // one dropped so is the line's pick (below).
      let deadDropped: { x: number; y: number; z: number } | null = null;
      if (deadEnd && !awayOk(deadEnd.end)) {
        deadDropped = deadEnd.end;
        deadEnd = null;
      }
      let refuge: { x: number; y: number; z: number; approach?: number } | null = deadEnd?.end ?? fromWitches ?? fromWarden ?? notByWarden ?? pickRefuge(allowed, { x: here.x, z: here.z }, near, ruledOut, legs > 0 ? start : undefined, ownWay, undefined, upFrom);
      if (!fromWitches && refuge && sightAt && legs > 0 && witchWaysKnobs.out && backIntoWitch(at, refuge, witches)) refuge = null;
      // 16k: after the first leg no plain pick by the warden (14g's backIntoWitch for the brute).
      if (wardens.length > 0 && !fromWarden && !notByWarden && refuge && legs > 0 && byWarden(at, refuge, wardens)) refuge = null;
      if (fromWitches && witchList.length === 0) brutePicks += 1;
      else if (fromWitches) witchPicks += 1;
      if (fromWarden) wardenBeyond += 1;
      else if (notByWarden) wardenNotBy += 1;
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_plan", { open: true, cells: cells.length, refuge, near: near.length, ...(awayKeys ? { awayMobs: awayMobs.length, awayCells: allowed.length } : {}) });
      // 22e2 (fleeAway.ts, fleeGroup's `cornered`): no refuge away from them though the terrain has one (the line's pick, its dead
      // end's far end first, goes toward or through them), or none at all after a leg with them still near (the line's flight ended there, standing, and they came on: the
      // review's nook rep, 12r's stand at 7.4 against three zombies): the flight goes no further. Among them already (one that strikes
      // within AWAY_INSIDE_REACH): this pick the line's (out between them), the next the rule's again. Else the no-way end below.
      if (!refuge && awayKeys) {
        const linePick = deadDropped ?? pickRefuge(allowedAll, { x: here.x, z: here.z }, near, ruledOut, legs > 0 ? start : undefined, ownWay, undefined, upFrom);
        if (linePick || (legs > 0 && near.length > 0)) {
          if (fleeAwayKnobs.inside && insideThem(strikersOf(near))) {
            (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_inside", awayWords(awayFrom, awayMobs));
            insidePick = true;
            continue;
          }
          // 22e2 (caveFlight17e.itest.ts notrail, the job `cave-fix`: the rule's end at once on the ledge, no pillar, struck 3 to 0.5,
          // where 17e2's held flight goes up its pillar untouched): under 17e's cave lock at the first pick, the held flight's answers
          // (fleeWith's "held", then heldOutOfCave: the pillar first, 19c's dig-in, the walls, the stand), not the no-way end at once.
          if (lock && legs === 0) return { done: false, text: "" };
          awayEnd = linePick ? `every way on leads toward them (${awayWords(awayFrom, awayMobs)})` : `no way on from here, them still near (${awayWords(awayFrom, awayMobs)})`;
          (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_away", awayEnd);
          break;
        }
      }
      if (!refuge) {
        if (legs === 0) return { done: false, text: "" };
        break;
      }
      const from = bot.entity.position.clone();
      const legStart = Date.now();
      let outcome = "there";
      let shieldCut = false;
      const m = flightMovements(usual);
      // 6i: with a drowned about, the water dearer still (no way through it while one over land is there).
      (m as unknown as { liquidCost: number }).liquidCost = drownedWithin(bot, 20) ? FLIGHT_LIQUID_COST * 10 : FLIGHT_LIQUID_COST;
      // 22e2: the walk keeps to the cells away from them (none toward one is stepped on).
      bot.pathfinder.setMovements(awayBarred ? awayMovements(m, awayBarred) : m);
      // 22e2: the plugin's live path, its way ahead read against the known hostiles where they are now (wayAheadToward).
      let wayNow: Array<{ x: number; y: number; z: number }> = [];
      const onPath = (r: { path?: Array<{ x: number; y: number; z: number }> }): void => {
        if (r?.path) wayNow = r.path;
      };
      if (awayBarred) bot.on("path_update" as never, onPath as never);
      let awayLook = 0;
      let towardNow = null as AwayMob | null;
      try {
        // 9m: the test's hang (flightHangKnobs): this leg's await does not end till the test lets it go, its abort ignored.
        const hang = flightHangKnobs.legs > 0;
        if (hang) flightHangKnobs.legs -= 1;
        const walk = (c: ActionContext): Promise<void> => (hang ? new Promise<void>((resolve) => flightHangKnobs.hung.push(resolve)) : runGoal(c, new goals.GoalNear(refuge.x, refuge.y, refuge.z, refuge === fromWarden || refuge === deadEnd?.end ? 0 : 1), Math.max(500, Math.min(REFUGE_LEG_MS, deadline - Date.now())), refuge === deadEnd?.end ? "to the dead end's far end" : "flee to dry open ground"));
        // 9e: with a witch's poison on, the leg cut for a meal where no witch sees the bot (cutForMeal).
        let forMeal = false;
        // 17b (iceKnock.ts, z17e-s6): a blow's knockback on ice planned again from where it put the bot, not back to the node
        // it was thrown past (toward the mob).
        const knocks = watchIceKnocks(bot, "flee to dry open ground");
        const mealWalk = (c: ActionContext): Promise<void> => (witchWaysKnobs.round ? cutForMeal(c, () => (forMeal = true))(walk) : walk(c));
        // 20a2: on the leg to the dead end's far end, held for the shield at a shot (the bow drawn, its arrow).
        const shotWalk = (c: ActionContext): Promise<void> => (deadEnd && refuge === deadEnd.end ? cutWhen(c, () => deadEndShot(bot, endShieldMs) !== null, () => (shieldCut = true), "a shot to block")(mealWalk) : mealWalk(c));
        // 22e2: the way ahead leads toward a known hostile now (one come into the way, or nearer): the leg cut, picked anew.
        const aheadToward = (): boolean => {
          if (towardNow || Date.now() - awayLook < AWAY_LOOK_MS || !bot.entity) return false;
          awayLook = Date.now();
          towardNow = wayAheadToward(bot.entity.position, wayNow, awayMobsOf(bot));
          return towardNow !== null;
        };
        const legWalk = (c: ActionContext): Promise<void> => (awayBarred ? cutWhen(c, aheadToward, () => undefined, "the way ahead leads toward a known hostile")(shotWalk) : shotWalk(c));
        try {
          await legWithSeal(ctx, seal, (c) => (hitWay ? cutWhenHit(c, hitWay, (n) => (digHit = n))(legWalk) : legWalk(c)), stall, "to dry open ground");
        } finally {
          knocks.stop();
        }
        if (forMeal) outcome = "a meal";
        if (digHit) outcome = "hit on the way";
        if (shieldCut) outcome = "the shield up";
        if (towardNow) {
          outcome = `toward ${(towardNow as AwayMob).name} ahead`;
          towardCuts += 1;
        }
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        outcome = error instanceof ActionError ? error.code : "error";
        if (error instanceof ActionError && error.code === "unreachable") ruledOut.add(`${refuge.x},${refuge.y},${refuge.z}`);
      } finally {
        if (awayBarred) bot.removeListener("path_update" as never, onPath as never);
      }
      // 20a2: the stop for the shield, then on to the far end (the next pick's).
      if (shieldCut && !digHit) {
        endShields += 1;
        endShieldMs += await shieldStopOnTheLeg(ctx);
      }
      const gained = bot.entity.position.distanceTo(from);
      // A leg that got nowhere (held by a mob, wedged): that refuge no more. 22e2: not one cut for a way ahead toward a mob (the next
      // pick reads the away cells afresh).
      if (gained < LEG_NO_GAIN && !shieldCut && !towardNow) ruledOut.add(`${refuge.x},${refuge.y},${refuge.z}`);
      if (legLog.length < 6) legLog.push(`${Math.round(gained)} in ${((Date.now() - legStart) / 1000).toFixed(1)} s ${outcome}`);
      legs += 1;
      // mode5 (wardenRun.ts): at 16k's refuge (out of its boom's reach, where it cannot follow) before a run: the body stays, no run.
      if (fromWarden && refuge === fromWarden && runExpected(bot)) {
        const f = bot.entity.position;
        if (Math.abs(f.y - refuge.y) <= 1.5 && Math.hypot(f.x - (refuge.x + 0.5), f.z - (refuge.z + 0.5)) <= 1.5) {
          noteRefuge(bot, refuge);
          break;
        }
      }
      // 20a: hit on the way: into the wall (19c's dig-in) or the walls where it stands; nothing of either, the flight on.
      if (digHit && digIn) {
        digTried = true;
        stopNavigation(bot);
        dugIn = await digIn(ctx, digHit);
        digHit = 0;
        if (dugIn) break;
      }
      // 20a: at the dead end's far end the walls and the hold in them; the leg ended elsewhere, read again at the next pick.
      if (deadEnd && refuge === deadEnd.end) {
        const f = bot.entity.position.floored();
        if (f.x === refuge.x && f.z === refuge.z && Math.abs(f.y - refuge.y) <= 1) {
          dugIn = await wallsAtDeadEnd(ctx, deadEnd, endShields ? `the shield up ${endShields} time${endShields === 1 ? "" : "s"} at its shots on the way (${(endShieldMs / 1000).toFixed(1)} s)` : "");
          break;
        }
        // 20a2: a leg held for the shield goes on to the far end.
        if (!shieldCut || digHit) deadEnd = null;
      }
      // 14k3 (witherLegStop, z13a-s1's bridge: the first leg ended at the crossing 6.5 to 7.5 off it, the next went into the stub
      // and the one after back past it): from a wither skeleton, the flight ends at this leg's end for the climb after it.
      if (witherLegStop.get(bot)?.()) break;
      const outOfPicks = gained < LEG_NO_GAIN && !towardNow && ruledOut.size >= 4;
      // 22e2 (the review's nook, its fix arm's second rep: four picks unreachable, the zombies 3 to 10 off): out of picks with the
      // rule on and them still near, the flight goes no further there either: the no-way end below (not with a warden weighed).
      if (outOfPicks && awayBarred) {
        const still = threats().filter((e) => stillNear(bot, e, safe));
        const mobs = still.length > 0 ? awayMobsOf(bot) : [];
        if (mobs.length > 0) {
          awayEnd = `no way on from here, them still near (${awayWords(bot.entity.position, mobs)})`;
          (bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_away", awayEnd);
          break;
        }
      }
      if (outOfPicks || (stall && stall.count >= STALLS_OUT)) break;
      // 9e: a witch's poison on (mealOutOfWitchSight reads it), a meal where no witch sees the bot.
      const ate = await mealOutOfWitchSight(ctx);
      if (ate) meals.push(ate);
    }
  } finally {
    bot.pathfinder.setMovements(usual);
  }
  // 22e2 (fleeAway.ts, the owner's word): where it went no further, fleeGroup's no-way end: the walls where it stands and the hold in
  // them, up a pillar first from wither skeletons, no blocks or walls that did not close the fight with the shield up.
  const end = awayEnd ? await noWayEnd(ctx, () => threats().filter((e) => !NO_MELEE.has(e.name)), awayEnd, true) : "";
  const moved = Math.round(bot.entity.position.distanceTo(start));
  const left = threats().filter((e) => stillNear(bot, e, safe));
  // 22e2 (the owner's word of 2026-12-04: no flight ends with "0 blocks"; the drill's `corridor`, fa-both3): the rule's end where the
  // bot got nowhere is said as no leg away, not as a run of 0 blocks.
  const stayed = end && moved === 0 ? `no leg away from them${legs ? ` (${legs} leg${legs === 1 ? "" : "s"}: ${legLog.join(", ")})` : ""}${towardCuts ? `, ${towardCuts} cut for a way toward them` : ""}` : "";
  const how = stayed || `ran ${moved} blocks to dry open ground (${legs} leg${legs === 1 ? "" : "s"}: ${legLog.join(", ")})${witchPicks ? `, ${witchPicks === legs ? "every leg" : `${witchPicks} leg${witchPicks === 1 ? "" : "s"}`} out of a witch's sight, not past it` : ""}${brutePicks ? `, ${brutePicks === legs ? "every leg" : `${brutePicks} leg${brutePicks === 1 ? "" : "s"}`} out of the brute's sight, not past it` : ""}${wardenBeyond ? `, ${wardenBeyond === legs ? "every leg" : `${wardenBeyond} leg${wardenBeyond === 1 ? "" : "s"}`} not past the warden, out of its sonic boom's reach wherever it walks` : ""}${wardenNotBy ? `, ${wardenNotBy === legs ? "every leg" : `${wardenNotBy} leg${wardenNotBy === 1 ? "" : "s"}`} not past the warden (no place out of its boom's reach it cannot follow to)` : ""}${meals.length ? `, ate ${meals.join(", ")} out of its sight` : ""}${towardCuts ? `, ${towardCuts} leg${towardCuts === 1 ? "" : "s"} cut for a way toward them` : ""}`;
  // 20a: dug into the wall (or walled in) after the blows on the way.
  if (dugIn) return { done: true, text: `${how}; ${dugIn}`, dug: true };
  // 22e2: the no-way end (no pillar or walls after it: fleeWith's outOfReachAfterStalls).
  if (end) return { done: true, text: `${how}; ${end}`, dug: true };
  if (left.length === 0) return { done: true, text: `${how}; no hostile within ${safe} blocks any more` };
  return { done: true, text: `${how}; still ${left.length} hostile${left.length === 1 ? "" : "s"} ${nearWords(left)}, nearest ${left[0].name} ${left[0].distance} blocks away` };
}

/**
 * The flight underground: back to places the bot has walked, not into passages it has not seen.
 * Every point of the trail is known to be walkable; each leg goes to the one farthest from the
 * hostiles, and the retreat ends when no point of the trail is clearly farther from them than
 * where the bot stands. With no trail it takes one short leg away and leaves the rest to the fight.
 * 10m: `pressed` (a wave's flight), legs as with one at hand from the first; legs along the trail (see `along` below).
 */
async function retreat(ctx: ActionContext, trail: TrailPoint[], rewind: (kept: TrailPoint[]) => void, seal: SealWatch | null = null, stall: StallWatch | null = null, pressed = false, away = false): Promise<string> {
  const { bot } = ctx;
  // 7j: those a seal behind it shuts off are no threat to go on from.
  const near = (): EntityInfo[] => {
    const within = nearbyEntities(bot, { kind: "hostile", maxDistance: SAFE_DISTANCE });
    // 8i: a witch in sight within WITCH_CLEAR too (stillNear); the others' read is the line's as it was.
    const ids = new Set(within.map((e) => e.id));
    const witches = nearbyEntities(bot, { kind: "hostile", maxDistance: WITCH_CLEAR, name: "witch" }).filter((e) => !ids.has(e.id) && stillNear(bot, e));
    const list = witches.length ? [...within, ...witches].sort((a, b) => a.distance - b.distance) : within;
    return seal ? seal.notShutOff(list) : list;
  };
  // The way back is weighed against every hostile the bot knows of, not only those after it: in 5g's
  // r1 the way back led to the arrival portal, where the piglins and hoglins it had passed waited.
  const known = (): EntityInfo[] => nearbyEntities(bot, { kind: "hostile", maxDistance: KNOWN_THREATS });
  const deadline = Date.now() + 12000;
  const start = bot.entity.position.clone();
  const threatDistance = (p: { x: number; y: number; z: number }, threats: EntityInfo[]): number =>
    Math.min(...threats.map((e) => Math.hypot(p.x - e.position.x, p.y - e.position.y, p.z - e.position.z)));
  let kept = trail;
  // 10m: back along the trail a few points at a time (RETREAT_LEG, wayBack's `along`), each leg walked only when the
  // plugin's plan to it is whole (wholePlan), a step of the trail climbed again with up to three blocks
  // (trailStepMovements; the climb rule's tower up to the trail's point: setTrailClimb): a wave's flight (`pressed`) from
  // its first leg, and with one at hand out of full gear below ground (`bareBelow`). On z10b-s2's stair the line's legs
  // to a point far along the trail had no way at all ("went 0 blocks", 10d) or walked the plugin's best part of a plan
  // under the stair into the open cave (this round's server test, the whole stair). `alongFrom`: the stalls before
  // the legs along the trail (one after them ends the retreat, as one before them did).
  const bareBelow = cautionOf(bot).armour !== "full" && normalizeDimension(bot.game?.dimension) === "overworld" && underRoof(bot);
  let along = false;
  let alongFrom = 0;
  // 10m3 (docs/phases/10m3.md, stairHeel.ts stairHeelKnobs.blow, the owner's word): the zombie at the heels on a one-wide stair, in the legs along the
  // trail: one turn and blow before the tower or a seal block.
  const heelOn = stairHeelKnobs.blow;
  const towersMet = new Set<string>();
  let heelLast = 0;
  let sealBlows = 0;
  const heelStopOf = (tower: { foot: string; cells: Set<string> } | null, to: { x: number; y: number; z: number }): (() => HeelStop | null) => () => {
    const now = Date.now();
    const here = bot.entity.position;
    const span = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    const known = knownHostiles(bot, HEEL_LOOK);
    const heelMob = known.filter((e) => WAVE_KINDS.has(e.name) && !(bot.entities[e.id] && fastStriker(bot.entities[e.id])) && span(e.position, to) > span(here, to)).sort((a, b) => a.distance - b.distance)[0] ?? null;
    const feetKey = `${Math.floor(here.x)},${Math.floor(here.y + 0.05)},${Math.floor(here.z)}`;
    const towerAhead = !!tower && tower.cells.has(feetKey) && !towersMet.has(tower.foot);
    const m = heelMoment({ heel: heelMob ? { name: heelMob.name, distance: heelMob.distance } : null, narrow: narrowAt((x, y, z) => bot.blockAt(new Vec3(x, y, z)), here), towerAhead, sealOpen: !!seal && !!heelMob && seal.open(heelMob.name), sealBlows, since: heelLast ? now - heelLast : Infinity }, heelOn);
    if (!m || !heelMob) return null;
    heelLast = now;
    if (m.moment === "tower" && tower) towersMet.add(tower.foot);
    if (m.moment === "seal") sealBlows += 1;
    return {
      act: async (c) => {
        const text = await heelBlow(c, heelMob.id, m.moment);
        (bot as unknown as { emit(event: string, data: unknown): void }).emit("stair_heel", `blow (${m.moment}): ${text}`);
        return text;
      }
    };
  };
  try {
    for (;;) {
      const threats = near();
      if (threats.length === 0 || Date.now() >= deadline) break;
      const all = known();
      const here = bot.entity.position;
      const now = threatDistance(here, all);
      // 7s: with a mob that strikes at hand, within RETREAT_ACROSS: a leg the plugin walks as it plans (a farther one was
      // planned whole first, the bot standing). Without one the line's way back (7j's stair: its seal needs that walk).
      // 10m: `pressed` (a wave's flight: the next of them is coming), as with one at hand from the first leg.
      const atHand = pressed || mobsAtHand(bot).length > 0;
      if (atHand && (pressed || bareBelow) && !along) {
        along = true;
        alongFrom = stall?.count ?? 0;
      }
      // 10m2 (zombieWave.ts waveFlightKnobs.through): in a wave's flight its own kinds stop no point of the way back (run past them).
      // 22e (fleeAway.ts, the owner's word: never past them): with the away rule on, the wave's kinds stop the way back as any mob does.
      // 22e2 (fleeAway.ts trailTowardFrom, `away`: the plain flight's way back under the away rule): the trail cut at its first point,
      // from the bot back, that leads toward a known hostile, read from where the bot stands; the leg's walk keeps off the cells toward one.
      const awayFrom = { x: here.x, y: here.y, z: here.z };
      const awayMobs: AwayMob[] = away ? awayMobsOf(bot) : [];
      const awayBarred = awayMobs.length ? awayBar(awayFrom, awayMobs) : null;
      const best = wayBack(kept, here, all, atHand ? RETREAT_ACROSS : Infinity, along ? RETREAT_LEG : Infinity, pressed && !fleeAwayKnobs.on ? (e) => passedInWave(e.name) : undefined, awayMobs.length ? trailTowardFrom(awayFrom, kept, awayMobs) : -1);
      // 10m2 (zombieWave.ts retreatGain): in a wave's flight a point farther from them at all (its way leads on up from there).
      if (!best || best.d < now + retreatGain(pressed)) {
        if (kept === trail) {
          // No way back leads further from them (none known, or the trail is all near them, as right
          // after a respawn): one short leg straight away, then the fight is the reflexes' business.
          // Before 4m only with no trail at all; at n3's respawn it went 0 blocks, four times a second.
          // Away from all of them, the nearer weighing more, not from the nearest alone: away from one
          // was towards another (5l: 5j's way-back test, a wither skeleton beside the way back, failed
          // once under load in the coordinator's shard run).
          let dx = 0;
          let dz = 0;
          for (const e of all.filter((h) => Math.hypot(h.position.x - here.x, h.position.z - here.z) <= KNOWN_THREATS)) {
            const ex = here.x - e.position.x;
            const ez = here.z - e.position.z;
            const d = Math.hypot(ex, ez) || 1;
            dx += ex / d / Math.max(1, d);
            dz += ez / d / Math.max(1, d);
          }
          if (dx === 0 && dz === 0) {
            dx = here.x - threats[0].position.x;
            dz = here.z - threats[0].position.z;
          }
          const length = Math.hypot(dx, dz) || 1;
          // The leg keeps clear of every hostile it does not stand by already (5n, the coordinator's
          // shard runs: with the way west walled, the plugin's way to the leg's end ran back up the
          // passage past the wither skeleton in its niche, "went 17 blocks back", within 1.0 of it).
          const usual = bot.pathfinder.movements;
          const clear = clearOfMovements(atHand ? flightMovements(usual) : usual, all.map((e) => e.position), here);
          bot.pathfinder.setMovements(awayBarred ? awayMovements(clear, awayBarred) : clear);
          try {
            await legWithSeal(ctx, seal, (c) => runGoal(c, new goals.GoalNearXZ(Math.floor(here.x + (dx / length) * 6), Math.floor(here.z + (dz / length) * 6), 1), 4000, "back off"), stall, "a leg back off").catch((error) => {
              if (ctx.signal.aborted) throw error;
            });
          } finally {
            bot.pathfinder.setMovements(usual);
          }
        }
        break;
      }
      // 7z (z1y-s4's room, entered by a drop of 6): with a mob that strikes at hand, the way back on foot, by the flight's
      // rules (no digging, no towers): by the body's rules the leg towered at the drop's foot under the blows, its jumps
      // moving the bot enough for the stall watch, 7 hits, dead (zombieCrowd7z.itest "drop" on the line).
      const from = bot.entity.position.clone();
      const usual = bot.pathfinder.movements;
      // 10m: along the trail, a step of it climbed again with up to three blocks (trailStepMovements), the climb rule's
      // tower up to the trail's point it walks back to (reacting.ts setTrailClimb).
      // 22e2: with the away rule, the cells toward a known hostile shut to the leg's walk (a copy of the body's rules without one at hand).
      const legMoves = atHand ? (along ? trailStepMovements(usual) : flightMovements(usual)) : awayBarred ? copyMovements(usual) : null;
      if (legMoves) bot.pathfinder.setMovements(awayBarred ? awayMovements(legMoves, awayBarred) : legMoves);
      if (along) setTrailClimb(bot, Math.floor(best.p.y + 0.05));
      const goal = new goals.GoalNear(best.p.x, best.p.y, best.p.z, 1);
      try {
        // 10m: a leg along the trail only on a whole plan (a part of one walked half a tower under the blows: 7z's drop).
        const whole = along ? await wholePlan(bot, goal, ALONG_PLAN_MS, () => ctx.signal.aborted) : null;
        // 10m3: the zombie at the heels looked for in the leg (its tower from the whole plan).
        const heel = along && heelOn ? heelStopOf(whole ? towerApproach(whole) : null, best.p) : null;
        if (!along || whole) await legWithSeal(ctx, seal, (c) => runGoal(c, goal, Math.max(500, Math.min(6000, deadline - Date.now())), "retreat along the way back"), stall, "the way back", heel);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
      } finally {
        if (along) setTrailClimb(bot, null);
        if (legMoves) bot.pathfinder.setMovements(usual);
      }
      const gained = bot.entity.position.distanceTo(from) >= LEG_NO_GAIN;
      // What lies beyond that point on the trail (towards where the bot was last) is not a way back any more.
      kept = kept.slice(0, best.i + 1);
      // 7z: no way there on foot (the leg ended where it began) with one still at hand: a stall, the open flight's turn.
      if (atHand && stall && stall.count === alongFrom && !gained) stall.cut("the way back");
      // 7s: stood still with a mob at hand: the flight takes another way (fleeWith).
      if (stall && stall.count > alongFrom) break;
    }
  } finally {
    rewind(kept);
  }
  const moved = Math.round(bot.entity.position.distanceTo(start));
  const left = near();
  const what = `went ${moved} blocks back the way it came`;
  if (left.length === 0) return `${what}; no hostile within 14 blocks any more`;
  return `${what}; still ${left.length} hostile${left.length === 1 ? "" : "s"} ${nearWords(left)}, nearest ${left[0].name} ${left[0].distance} blocks away`;
}

/** 10m: a retreat's leg along the trail is walked when the plugin's plan to it is whole within this (wholePlan). */
const ALONG_PLAN_MS = 500;

/**
 * 10m: whether the plugin's plan to `goal` from where the bot stands, by the movements set now, is whole ("success")
 * within `ms`; planned in the plugin's slices with the event loop let go between them (nav.ts stagedGoto's way).
 */
async function wholePlan(bot: Bot, goal: goals.Goal, ms: number, halted: () => boolean): Promise<PlanNode[] | null> {
  type Planning = { getPathFromTo(m: Movements, from: Vec3, g: goals.Goal, o: { timeout: number }): Generator<{ result: { status: string; path?: PlanNode[] } }> };
  const gen = (bot.pathfinder as unknown as Planning).getPathFromTo(bot.pathfinder.movements, bot.entity.position, goal, { timeout: ms });
  let result = gen.next().value?.result;
  while (result?.status === "partial") {
    // w12 (pathBudget.ts): the event loop let go as before, and with more bots in the process until the window has room.
    await pathTurn();
    if (halted()) return null;
    result = gen.next().value?.result;
  }
  // 10m3: the plan itself (its tower: stairHeel.ts towerApproach), when whole.
  return result?.status === "success" ? (result.path ?? []) : null;
}

/**
 * 10m3 (docs/phases/10m3.md, stairHeel.ts "blow", the owner's word): one turn and blow at the zombie at the heels before the tower or a seal block:
 * stopped and landed, the weapon in hand (chooseWeapon), the hit at it where it is in reach and sight (vanilla.ts), its
 * knockback a block or so down the stair. Says what it did.
 */
async function heelBlow(ctx: ActionContext, id: number, moment: string): Promise<string> {
  const { bot } = ctx;
  stopNavigation(bot);
  for (const control of ["forward", "back", "left", "right", "sprint", "jump"] as const) bot.setControlState(control, false);
  await waitFor(ctx, () => bot.entity.onGround, 400, 50);
  const mob = bot.entities[id];
  if (!mob?.position) return "the one at its heels gone";
  const from = mob.position.distanceTo(bot.entity.position);
  const weapon = chooseWeapon(bot);
  const item = weapon ? bot.inventory.items().find((i) => i.name === weapon) : undefined;
  if (item && bot.heldItem?.name !== weapon) await bot.equip(item, "hand").catch(() => undefined);
  const reach = entityInReach(bot, mob);
  const before = moment === "tower" ? "before the tower" : moment === "seal" ? "before a seal block" : "on the stair";
  if (!reach.ok) return `${before}: the ${mob.name} at its heels ${from.toFixed(1)} off out of reach (${reach.why})`;
  await bot.lookAt(reach.point, true);
  bot.attack(mob);
  // The server moves a mob after the tick's packets: a tick or two after the hit.
  await sleep(ctx, 200);
  const after = bot.entities[id]?.position?.distanceTo(bot.entity.position);
  return `${before}: turned and struck the ${mob.name} at its heels ${from.toFixed(1)} off${after !== undefined ? `, ${after.toFixed(1)} off after it` : ""}`;
}

/** A retreat's short leg keeps this far (across) from a hostile, but from those by the bot already (5n). */
export const LEG_CLEAR_OF = 3;

/**
 * The usual rules with every cell within LEG_CLEAR_OF across (and 3 up or down) of one of `hostiles`
 * shut, but for those within LEG_CLEAR_OF of `from` (the bot stands by them already: its own cell
 * and the first steps away stay open). A copy: the usual rules are not changed.
 */
export function clearOfMovements(usual: Movements, hostiles: ReadonlyArray<{ x: number; y: number; z: number }>, from: { x: number; y: number; z: number }): Movements {
  type Step = (block: { position?: Vec3 }) => number;
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
  const away = hostiles.filter((h) => Math.hypot(h.x - from.x, h.z - from.z) > LEG_CLEAR_OF + 1);
  const shut: Step = (block) => {
    const p = block.position;
    if (!p) return 0;
    return away.some((h) => Math.abs(p.y - h.y) <= 3 && Math.hypot(p.x + 0.5 - h.x, p.z + 0.5 - h.z) <= LEG_CLEAR_OF) ? FORBIDDEN : 0;
  };
  const steps = (usual as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep ?? [];
  (m as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep = [...steps, shut];
  return m;
}

/** A way back that comes this near a hostile, nearer than the bot is to it now, passes by it. */
export const PASS_BY = 5;
/**
 * 7s: with a mob that strikes at hand (flightStall.ts mobsAtHand), a retreat's leg goes to a trail point at most this far
 * across: one the plugin plans as it walks. Farther, the walk's stages plan the whole way first with the bot standing
 * (nav.ts stagedGoto, beyond EDGE_LOOK_WHOLE_WITHIN): in z1w-s1 a point 27 across on a hilltop, through rock with digging
 * and towers, 6 s of it with a zombie at the bot. Not without one: on 7j's stair (a creeper 4 off, a bogged below) the
 * cap's nearer point, walked by the plugin's own goto, cost the seal behind the bot in 2 of 5 reps (the line 3 of 3).
 */
export const RETREAT_ACROSS = EDGE_LOOK_WHOLE_WITHIN - 2;
/** The check below, on (a switch for measuring it against the way before). */
export const STOP_SHORT = true;

/**
 * The trail point a retreat goes to next: the one farthest from every known hostile, at least 2
 * away, whose way there (the trail from it to where the bot is) does not pass by a hostile: within
 * PASS_BY of one, and nearer to it than the bot is now. So a retreat stops short of a mob on its way
 * back instead of running past it (5j: twice in one n3 run "went 12 blocks back the way it came;
 * ... nearest wither_skeleton 0.8 blocks away", and dead). Null when none is left.
 * 10m: `along`, only the trail's last this many points (a leg back along it a few points at a time: the plugin's plan
 * to a point far along it, through places the trail never went, took the open cave under z10b-s2's stair).
 * 10m2: `passable`, the hostiles that cut no point off (a wave's own zombies in its flight: zombieWave.ts passedInWave);
 * they still weigh in the point's distance from them all.
 * 22e2 (fleeAway.ts trailTowardFrom, the plain flight's way back under the away rule): `cutAt`, the first point from the end back
 * that leads toward a known hostile; it and everything before it are cut off too.
 */
export function wayBack<H extends { position: { x: number; y: number; z: number } }>(
  trail: Array<{ x: number; y: number; z: number }>,
  here: { x: number; y: number; z: number },
  hostiles: H[],
  maxAcross = Infinity,
  along = Infinity,
  passable?: (e: H) => boolean,
  cutAt = -1
): { p: { x: number; y: number; z: number }; i: number; d: number } | null {
  const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const nearest = (p: { x: number; y: number; z: number }): number => Math.min(...hostiles.map((e) => dist(p, e.position)));
  // From the end of the trail (where the bot is) back: the first point that passes by a hostile, and everything before it, is cut off.
  let open = 0;
  if (STOP_SHORT) {
    for (let i = trail.length - 1; i >= 0; i--) {
      if (hostiles.some((e) => !passable?.(e) && dist(trail[i], e.position) < PASS_BY && dist(trail[i], e.position) < dist(here, e.position) - 1)) {
        open = i + 1;
        break;
      }
    }
  }
  open = Math.max(open, cutAt + 1);
  return (
    trail
      .map((p, i) => ({ p, i, d: nearest(p) }))
      .filter((c) => c.i >= open && c.i >= trail.length - along && dist(c.p, here) >= 2 && Math.hypot(c.p.x - here.x, c.p.z - here.z) <= maxAcross)
      .sort((a, b) => b.d - a.d)[0] ?? null
  );
}

const EYE_HEIGHT = 1.62;

/**
 * True when nothing solid lies between `from` and the eyes of a bot standing at `feet`. Against the
 * blocks' real shapes (no matcher: with one, prismarine counts every fence, bar or slab as a full
 * cube): a fortress fence is no cover from a blaze's fireball (4m).
 */
function inSightOf(bot: Bot, from: Vec3, feet: { x: number; y: number; z: number }): boolean {
  const to = new Vec3(feet.x, feet.y + EYE_HEIGHT, feet.z);
  const distance = from.distanceTo(to);
  if (distance < 0.5) return true;
  const hit = bot.world.raycast(from, to.minus(from).normalize(), distance);
  return !hit;
}

/**
 * 10v (the knock drill's "side": a skeleton across the lava shooting at the bot on its bridge one block wide; since 10n each
 * arrow carries the bot about a block across, off the bridge into the lava; on the line no arrow moved it): a stand where
 * the shooter's push (its way from the shooter through the bot) carries the bot over a deadly edge within PUSH_KEEP
 * (fightEdge.ts pushCarriesOver) is no stand to take cover at: back along the way it came first, to the nearest point of it
 * (from its end) where that push is clear and no deadly drop or lava is beside; the cover from there as ever (the guard
 * beside the walk raises the shield toward a shot where one is carried: a blocked arrow pushes nothing). Words, or "" when
 * the stand's push is clear or no such point is on the trail.
 */
async function offTheEdgeFirst(ctx: ActionContext, shooter: Vec3, trail: TrailPoint[], fallsToDeath: (p: Vec3) => boolean): Promise<string> {
  const { bot } = ctx;
  const lookup = (p: Vec3) => bot.blockAt(p);
  // On the level the feet stand at (an arrow's hop still in the air when the reaction starts: the knock drill's side, 1.5 s).
  const here = new Vec3(bot.entity.position.x, Math.floor(bot.entity.position.y + 0.01), bot.entity.position.z);
  const way = (p: Vec3Like): { x: number; z: number } => ({ x: p.x - shooter.x, z: p.z - shooter.z });
  if (!pushCarriesOver(lookup, here, way(here), bot.health)) return "";
  const back = pushClearPointBack(lookup, trail, here, shooter, bot.health, (p) => fallsToDeath(new Vec3(p.x, p.y, p.z)));
  if (!back) return "";
  try {
    await runGoal(ctx, new goals.GoalNear(back.x, back.y, back.z, 0.5), 8000, "off the edge");
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  }
  return `its push would carry the bot over a deadly edge: ${Math.round(bot.entity.position.distanceTo(here))} back the way it came, to (${Math.round(back.x)}, ${Math.round(back.y)}, ${Math.round(back.z)})`;
}

/** 18d: a skeleton's eyes over its feet (vanilla's, of its 1.99): the sight 18d's covers read (takeCover's `eyes`). */
const SKELETON_EYES = 1.74;
/** 20c2: a blaze's eyes over its feet (vanilla's 0.85 of its 1.8): the sight its salvo's cover reads (takeCover's `eyes`). */
const BLAZE_EYES = 1.53;

/**
 * Walks to the nearest spot out of the shooter's sight: the places the bot walked recently
 * first (known to be walkable), then cells around it. Stays put if there is none. 10v: off a stand
 * the shooter's push carries the bot over a deadly edge from first (offTheEdgeFirst). 8v6: `alsoFrom`, coverFrom's (18j): the
 * spot out of those eyes' sight too (the blazes beside a held skeleton); `stay`, coverFrom's: with no spot and no wall, no walk.
 */
async function takeCover(ctx: ActionContext, shooterId: number, trail: TrailPoint[], eyes?: number, alsoFrom?: () => Vec3[], stay = false): Promise<string> {
  const { bot } = ctx;
  // 18d: `eyes`, the shooter's sight read from that height over its feet (a skeleton's eyes, SKELETON_EYES), not its middle:
  // from a pillar the middle, 0.75 lower, hid cells beside its base that its eyes see (the server test's first cover, 2 off).
  const eye = (): Vec3 | null => {
    const s = bot.entities[shooterId];
    return s?.position ? s.position.offset(0, eyes ?? (s.height ?? 1.8) / 2, 0) : null;
  };
  const shooterAt = eye();
  if (!shooterAt) return "the shooter is gone";
  // (A ghast's shots have their own rules: 8w's step aside, 7n's firm ground, 10v's step aside beside a standing program.)
  if (bot.entities[shooterId]?.name !== "ghast") {
    const lookup = (p: Vec3) => bot.blockAt(p);
    const deadly = (p: Vec3): boolean => deepestDropBeside(lookup, p.floored()) >= unsafeDrop(bot.health) || lavaBeside(lookup, p.floored());
    const off = await offTheEdgeFirst(ctx, shooterAt, trail, deadly);
    if (off) {
      const rest = await coverFrom(ctx, shooterId, trail, eye, alsoFrom, stay);
      return `${off}; ${rest}`;
    }
  }
  return coverFrom(ctx, shooterId, trail, eye, alsoFrom, stay);
}

/**
 * 8v6 (heldCoverKnobs, docs/phases/8v6.md): `stay`, with no spot and no wall the bot stays where it is (the guard's shield beside
 * whatever runs), not back along the trail nor 13w's flight from a walking shooter: the cover from a skeleton held beside a blaze
 * (the drill's second measure, a wait rep on server 8: no spot and no wall, the walk ran the field 10 s in the blaze's line). The
 * wall too only from where the bot stands (buildCover's `stay`).
 */
async function coverFrom(ctx: ActionContext, shooterId: number, trail: TrailPoint[], eye: () => Vec3 | null, alsoFrom: () => Vec3[] = () => [], stay = false): Promise<string> {
  const { bot } = ctx;
  const from = eye();
  if (!from) return "the shooter is gone";
  const here = bot.entity.position.clone();
  // 7n: from a ghast cover within a short walk (it shoots every 3 s); else the wall of carried blocks (buildCover).
  const ghast = bot.entities[shooterId]?.name === "ghast";
  // 11i: the way the bot came only as far back as it can walk now: not past a climb it made in water (fightEdge.ts
  // walkableBackFrom; z10x-s2's waterfall: no walk goes down inside it, and a step off its top is the drop beside it).
  const walkable = trail.slice(walkableBackFrom((p) => bot.blockAt(p), trail));
  const candidates: Vec3[] = walkable
    .slice(-80)
    .map((p) => new Vec3(p.x, p.y, p.z))
    .filter((p) => p.distanceTo(here) <= (ghast ? 10 : 20));
  const feet = here.floored();
  for (let r = 2; r <= 6; r += 2) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const cell = feet.offset(dx * r, 0, dz * r);
      const floor = bot.blockAt(cell.offset(0, -1, 0));
      const body = [bot.blockAt(cell), bot.blockAt(cell.offset(0, 1, 0))];
      // No cell with fire in it or beside it (5j: 5i's n3 08-30 went back and forth between cover and
      // the blaze's fire under its feet, take_cover and out_of_fire in turn, eight times in 30 s).
      if (floor?.boundingBox === "block" && body.every((b) => b && b.boundingBox === "empty" && b.name !== "lava" && !BURNING_BLOCKS.has(b.name)) && !fireBeside(bot, cell)) candidates.push(cell.offset(0.5, 0, 0.5));
    }
  }
  // 5s: at low health no cover beside a drop the health would not outlive (an arrow's push there is
  // the fall: 5p's r1 R168, "doomed to fall by Skeleton" at health 1.5, a drop of 6.3).
  // 7n: at any health by 7b's margin (fightEdge.ts unsafeDrop; 5s's was health + 3 at 8 and less), none beside lava,
  // and from a ghast none on a floor its burst takes from under the feet (blastFloor.ts, z1t-s4).
  const lookup = (p: Vec3) => bot.blockAt(p);
  const resistance = resistanceOf(bot);
  const fallsToDeath = (p: Vec3): boolean => deepestDropBeside(lookup, p.floored()) >= unsafeDrop(bot.health) || lavaBeside(lookup, p.floored()) || (ghast && floorGivesWay(lookup, resistance, p, bot.health) !== null);
  // 13w: from a walking shooter no spot whose way leads nearer it (bareShooterKnobs.coverSide: z13l-s7's ran past it).
  const walking = bareShooterKnobs.coverSide && WALKING_SHOOTERS.has(bot.entities[shooterId]?.name ?? "");
  const sideOk = (p: Vec3Like): boolean => !walking || !wayNearerShooter(here, p, from);
  // 18j (blazeRest.ts): the rest's cover out of the sight of every blaze that sees the bot, not of the nearest only.
  const others = alsoFrom();
  const spot = candidates.filter((p) => !inSightOf(bot, from, p) && others.every((o) => !inSightOf(bot, o, p)) && !fireBeside(bot, p.floored()) && !fallsToDeath(p) && sideOk(p)).sort((a, b) => a.distanceTo(here) - b.distanceTo(here))[0];
  if (!spot) {
    // Nowhere to hide: make cover where it stands, a wall of carried blocks towards the shooter.
    const built = await buildCover(ctx, from, stay);
    if (built) return built;
    if (stay) return "found no cover nearby; stayed, the shield beside";
    // In the open: a target that moves is harder to hit than one that stands. Back along the trail.
    const last = walkable.slice(-40);
    const backOk = (p: TrailPoint): boolean => Math.hypot(p.x - here.x, p.y - here.y, p.z - here.z) >= COVER_BACK_MIN && !fallsToDeath(new Vec3(p.x, p.y, p.z)) && sideOk(p);
    let back = last.find(backOk);
    // cover1 (coverBack.ts coverBackKnobs.away, docs/phases/cover1.md; cm4gd-03: 24 back along the trail, 13 nearer the blaze 52
    // off and onto two wither skeletons by the trail; the owner's word: take_cover does not run back to the danger): the way back
    // only as far as it leads toward no danger (the shooter, `alsoFrom`'s, the known mobs: backTowardFrom); none left, one leg
    // away from them (coverLegAway); none of that either, no walk (the guard's shield beside what runs next, as 8v6's `stay`).
    let toward: string | null = null;
    const shooterEyes = [from, ...others];
    const mobs = coverBackKnobs.away && back ? awayMobsOf(bot) : [];
    if (coverBackKnobs.away && back) {
      const cut = backTowardFrom(here, last, shooterEyes, mobs);
      if (cut) {
        const kept = last.slice(cut.index + 1).find(backOk);
        if (kept !== back) {
          toward = towardWords(cut, here, bot.entities[shooterId]?.name ?? "shooter");
          (bot as unknown as { emit(event: string, what: string): void }).emit("cover_back", `at ${here.x.toFixed(1)},${here.y.toFixed(1)},${here.z.toFixed(1)}: the way back to (${Math.round(back.x)}, ${Math.round(back.y)}, ${Math.round(back.z)}) leads toward ${toward} from its point ${last.length - cut.index} back; ${kept ? `back to (${Math.round(kept.x)}, ${Math.round(kept.y)}, ${Math.round(kept.z)}) only` : "no way back"}`);
        }
        back = kept;
      }
    }
    // 13w: from a walking shooter with no cover on the bot's side and no way back that keeps from it: away, out of its sight
    // or beyond its shots' reach (the bare flight's end).
    if (!back && walking) {
      bareFlightFrom.set(bot, new Set([shooterId]));
      try {
        return `found no cover on its side; ${await flee(ctx, null, () => undefined)}`;
      } finally {
        bareFlightFrom.delete(bot);
      }
    }
    if (!back && toward) {
      const went = await coverLegAway(ctx, here, shooterEyes, mobs, fallsToDeath);
      if (went !== null) return `found no cover nearby; the way back leads toward ${toward}: went ${went} blocks away from it`;
      return `found no cover nearby; the way back leads toward ${toward}, and no way leads away: no walk${carriesShield(bot) ? ", the shield beside" : ""}`;
    }
    if (!back) return "found no cover nearby";
    try {
      await runGoal(ctx, new goals.GoalNear(back.x, back.y, back.z, 1), 6000, "back off");
    } catch (error) {
      if (ctx.signal.aborted) throw error;
    }
    return `found no cover nearby; went ${Math.round(bot.entity.position.distanceTo(here))} blocks back the way it came`;
  }
  try {
    await runGoal(ctx, new goals.GoalNear(spot.x, spot.y, spot.z, 0.5), 8000, "take cover");
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  }
  const now = eye();
  const covered = (!now || !inSightOf(bot, now, bot.entity.position)) && alsoFrom().every((o) => !inSightOf(bot, o, bot.entity.position));
  return covered ? `out of its sight ${Math.round(bot.entity.position.distanceTo(here))} blocks from where it was hit` : "still in its sight";
}

/**
 * cover1 (coverBack.ts, docs/phases/cover1.md): take_cover's one leg away where its way back leads toward the danger. Of the dry
 * cells the bot can walk to within COVER_AWAY_RADIUS by cells none of which is toward a danger (coverBar: the shooters' `eyes`,
 * the known `mobs`), outside the zones the flight keeps out of, the best (pickAwayCells) that is beside no deadly drop, lava or
 * fire; the walk on the flight's rules (no digging, no placing) with those cells shut, COVER_AWAY_MS at most. The blocks gone, or
 * null: no such cell, or the walk got nowhere.
 */
async function coverLegAway(ctx: ActionContext, here: Vec3, eyes: ReadonlyArray<Vec3>, mobs: ReadonlyArray<AwayMob>, fallsToDeath: (p: Vec3) => boolean): Promise<number | null> {
  const { bot } = ctx;
  const lookup: CellLookup = (x, y, z) => {
    const id = bot.world.getBlockStateId(new Vec3(x, y, z));
    return id === undefined || id === null ? null : (bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined);
  };
  // From the block the bot stands on (over a block's edge its position floors to the cell beside, with no floor: nav.ts).
  const feet = supportingCell((p) => bot.blockAt(p), here) ?? here.floored();
  const barred = coverBar(here, eyes, mobs);
  const cells = reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, COVER_AWAY_NODES, COVER_AWAY_RADIUS, { dry: true, pass: (x, y, z) => !barred(x, y, z) });
  const allowed = outsideSpawners(bot, outsideBastions(bot, outsideOutposts(bot, cells)));
  const cell = pickAwayCells(allowed, here, [...eyes, ...mobs]).find((c) => {
    const p = new Vec3(c.x + 0.5, c.y, c.z + 0.5);
    return !fallsToDeath(p) && !fireBeside(bot, p.floored());
  });
  const emit = (what: string): void => void (bot as unknown as { emit(event: string, what: string): void }).emit("cover_back", what);
  if (!cell) {
    emit(`no cell away from them among the ${cells.length} it can walk to within ${COVER_AWAY_RADIUS}`);
    return null;
  }
  emit(`a leg away to (${cell.x}, ${cell.y}, ${cell.z}), ${cell.steps} steps`);
  const usual = bot.pathfinder.movements;
  bot.pathfinder.setMovements(awayMovements(flightMovements(usual), barred));
  try {
    await runGoal(ctx, new goals.GoalNear(cell.x, cell.y, cell.z, 1), COVER_AWAY_MS, "away from its fire");
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  } finally {
    bot.pathfinder.setMovements(usual);
  }
  const went = bot.entity.position.distanceTo(here);
  return went >= 1 ? Math.round(went) : null;
}

/**
 * Two carried blocks (three if the shooter sees over them) in the cell next to the bot towards the
 * shooter. On n2, take_cover "found no cover nearby" at health 9 with cobblestone in the inventory,
 * and the bot burned. Returns what it did, or null when it could not build.
 * 8v6 (heldCoverKnobs, docs/phases/8v6.md): `stay`, each block placed from where the bot stands (place's stayPut, no lean), no
 * walk into a position to click a face: the drill's third measure, of 7 such covers 3 walked the bot 3 to 5 blocks to the ledge's
 * foot under the skeleton, in the blaze's line (8v3's wait case, what 8v4 holds the defend from), 2 stood there to the time limit.
 */
async function buildCover(ctx: ActionContext, shooterEyes: Vec3, stay = false): Promise<string | null> {
  const { bot } = ctx;
  const block = CLIMB_BLOCKS.find((name) => bot.inventory.items().some((i) => i.name === name));
  if (!block) return null;
  const stepFrom = (cell: Vec3): Vec3 => {
    const dx = shooterEyes.x - (cell.x + 0.5);
    const dz = shooterEyes.z - (cell.z + 0.5);
    return Math.abs(dx) >= Math.abs(dz) ? new Vec3(Math.sign(dx), 0, 0) : new Vec3(0, 0, Math.sign(dz));
  };
  // cover1 (coverBack.ts coverBackKnobs.wall, docs/phases/cover1.md; cm4gd-03: 120 cobblestone carried, the bot at z 27.80 on the
  // corner of its bridge's block, its box 0.10 into the wall's cell z 28: "where the bot's own body is", refused at once, no wall):
  // the wall's cell one the body reaches into, or the body over the edge of the block it stands on: onto that block's middle
  // first, at a sneak (no step off it), the wall from there. Not with `stay` (8v6: nothing but the clicks).
  if (coverBackKnobs.wall && !stay && bot.entity.onGround) {
    const own = bot.entity.position.floored();
    const stand = supportingCell((p) => bot.blockAt(p), bot.entity.position) ?? own;
    const wall = stand.plus(stepFrom(stand));
    // Another column only: on a low block (soul sand) the cell stood on is one higher than the position floors to.
    if (stand.x !== own.x || stand.z !== own.z || wallInBody(bot.entity.position, wall)) {
      const was = offCellMiddle(bot.entity.position, stand);
      const now = await toNookMiddle(ctx, stand);
      (bot as unknown as { emit(event: string, what: string): void }).emit("cover_back", `the wall's cell (${wall.x}, ${wall.y}, ${wall.z}) held the bot's own body: onto the middle of (${stand.x}, ${stand.y}, ${stand.z}) first, ${was.toFixed(2)} off it, then ${now.toFixed(2)}`);
    }
  }
  const feet = bot.entity.position.floored();
  const step = stepFrom(feet);
  const base = feet.plus(step);
  let placed = 0;
  for (const dy of [0, 1, 2]) {
    if (dy === 2 && !inSightOf(bot, shooterEyes, bot.entity.position)) break;
    const cell = base.offset(0, dy, 0);
    if (bot.blockAt(cell)?.boundingBox !== "empty") continue;
    try {
      await place(ctx, block, cell, stay ? { stayPut: true, noLean: true } : {});
      placed += 1;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      break;
    }
  }
  if (placed === 0) return null;
  return inSightOf(bot, shooterEyes, bot.entity.position) ? `built ${placed} blocks of cover, still in its sight` : `built ${placed} blocks of cover; out of its sight`;
}

/**
 * The pathfinder does not plan a way out of lava, so steer by hand to the nearest footing that
 * neither burns nor is lava. Out of lava, water puts the fire out if there is some close by.
 */
async function escapeBurning(ctx: ActionContext, lava: boolean): Promise<string | void> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  let target: Vec3 | null = null;
  // Out of fire (not lava): a cell beside no deadly drop first (5i: n3 jumped out of soul fire at a
  // cliff's edge and ran on 41 blocks down); else the nearest, as before.
  const dimension = String(bot.game?.dimension ?? "");
  // 5x: out of fire, a cell with lava beside it only when there is no other (5u's magma-lava drill and the arena's
  // bridges: the off-magma reflex took the bot into the lava by them; off magma is magmaWayOff.ts's since 9h).
  const lavaBeside = (cell: Vec3): boolean => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [-1, 0]) if (bot.blockAt(cell.offset(dx, dy, dz))?.name === "lava") return true;
    return false;
  };
  const edge = (cell: Vec3): boolean => !lava && (cliffEdgeStepCost(dimension, (p) => bot.blockAt(p), cell) > 0 || lavaBeside(cell));
  // 8w (z5b-s2: "done" four times in the air of a jump off soul sand or at the fire's edge, back in a fire within 0.05 to
  // 0.9 s): out of fire on foot to a cell clear of it, out only on the ground (fireWayOut.ts). Lava as before.
  if (!lava) return stepOutOfFire(ctx, edge);
  let fallback: Vec3 | null = null;
  let fallbackRing = 0;
  for (let radius = 1; radius <= 6 && !target; radius++) {
    // The nearest ring with a footing wins; within it, one beside no deadly drop (or lava: one ring
    // more is looked at for a cell clear of it, 5x).
    if (fallback && radius > fallbackRing + 1) break;
    for (let dx = -radius; dx <= radius && !target; dx++) {
      for (let dz = -radius; dz <= radius && !target; dz++) {
        // From a floor a jump reaches one block up, no more (two up is for climbing out of lava).
        for (let dy = -1; dy <= 2 && !target; dy++) {
          const cell = feet.offset(dx, dy, dz);
          const at = bot.blockAt(cell);
          const above = bot.blockAt(cell.offset(0, 1, 0));
          const below = bot.blockAt(cell.offset(0, -1, 0));
          const burns = (name: string): boolean => name === "lava" || BURNING_BLOCKS.has(name);
          if (at && above && below && at.boundingBox === "empty" && !burns(at.name) && above.boundingBox === "empty" && !burns(above.name) && below.boundingBox === "block" && below.name !== "magma_block") {
            if (!edge(cell)) target = cell;
            else if (!fallback) {
              fallback = cell;
              fallbackRing = radius;
            }
          }
        }
      }
    }
  }
  target ??= fallback;
  stopNavigation(bot);
  // Out of fire on a floor: a step, no sprinting jump and no steps after (5i: those 300 ms carried
  // n3 past the edge); a jump only when the cell is a block up.
  const step = !lava;
  try {
    if (target) await bot.lookAt(target.offset(0.5, 1.2, 0.5), true);
    bot.setControlState("forward", true);
    if (!step || (target && target.y > feet.y)) bot.setControlState("jump", true);
    if (!step) bot.setControlState("sprint", true);
    await waitFor(ctx, () => !inLava(bot) && !inFire(bot) && !onMagma(bot), 6000, 50);
    if (!step) await sleep(ctx, 300); // a few more steps so the bot is clear of the edge of the lava
  } finally {
    bot.clearControlStates();
  }
  if (!lava) return;
  // Still burning: water puts the fire out.
  const waterId = bot.registry.blocksByName.water?.id;
  const water = waterId === undefined ? null : bot.findBlock({ matching: waterId, maxDistance: 12 });
  if (water) {
    await runGoal(ctx, new goals.GoalBlock(water.position.x, water.position.y, water.position.z), 6000, "reach water").catch(() => undefined);
  }
}

/** True when the water above the head reaches open air before any solid block. */
function openWaterAbove(bot: Bot): boolean {
  const head = bot.entity.position.offset(0, 1.62, 0).floored();
  for (let dy = 1; dy <= 24; dy++) {
    const block = bot.blockAt(head.offset(0, dy, 0));
    if (!block) return true;
    if (holdsWater(block) && block.boundingBox === "empty") continue;
    return block.boundingBox !== "block";
  }
  return false;
}

/**
 * Up to air: straight up when the water above opens to the sky, else back along the trail to the
 * last place where the head was out of water. Swimming straight up under a cave ceiling drowned
 * the bot four times in one afternoon (k4, e2).
 */
async function swimUp(ctx: ActionContext, trail: TrailPoint[]): Promise<string> {
  const { bot } = ctx;
  stopNavigation(bot);
  // The head out of the water, not merely where no air is lost: in a bubble column none is.
  const breathing = (): boolean => !eyesInWater(bot) && (bot.oxygenLevel ?? 20) >= 15;
  if (!openWaterAbove(bot)) {
    const here = bot.entity.position;
    const air = [...trail].reverse().find((p) => p.air && Math.hypot(p.x - here.x, p.y - here.y, p.z - here.z) <= 32);
    if (air) {
      try {
        await runGoal(ctx, new goals.GoalNear(air.x, air.y, air.z, 1), 12000, "swim back to air");
      } catch (error) {
        if (ctx.signal.aborted) throw error;
      }
      const back = Math.round(bot.entity.position.distanceTo(here));
      // 8a: "to air" only when the air came back (airPocket.ts heldForAir); else on, as from under water.
      if (!headInWater(bot) && (await waitFor(ctx, breathing, 4000, 100))) {
        return `no way up under the ceiling; swam ${back} blocks back the way it came, to air`;
      }
      if (back >= 3) {
        // Most of the way back; the last stretch is straight up.
        await jumpToAir(ctx, breathing);
        return breathing() ? `no way up under the ceiling; swam ${back} blocks back the way it came, then up to air` : "still under water";
      }
    }
  }
  // A bubble column over magma pulls down harder than swimming lifts: out of it sideways first.
  const sideways = await leaveDownwardColumn(ctx);
  await jumpToAir(ctx, breathing);
  return `${sideways ? `${sideways}; ` : ""}${breathing() ? "swam up to air" : "still under water"}`;
}

async function jumpToAir(ctx: ActionContext, breathing: () => boolean): Promise<void> {
  try {
    ctx.bot.setControlState("jump", true);
    await waitFor(ctx, breathing, 9000, 100);
  } finally {
    ctx.bot.clearControlStates();
  }
}

/** 12m: a line of the turn toward a sound, for the trace (eval/runner.ts "sound_turn"); nothing in the body listens. */
function tellSoundTurn(bot: Bot, line: string): void {
  try {
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("sound_turn", line);
  } catch {
    // the trace's trouble only
  }
}

/** A record for the trace's overlay (ov1, src/overlay/recorder.ts), as a bot event; nothing in the body listens. */
function tellTrace(bot: Bot, event: string, data: Record<string, unknown>): void {
  try {
    (bot as unknown as { emit(event: string, data: unknown): void }).emit(event, data);
  } catch {
    // the trace's trouble only
  }
}

/**
 * 10l: a reflex's fight with an enderman (the defend reaction, the low-health one's fight on): endermanFight.ts's fight,
 * then the pearl of a kill picked up (the owner: always), room made for it. Its line.
 */
async function fightEndermanThenPearl(ctx: Parameters<typeof fightEnderman>[0], id: number, timeoutMs: number): Promise<string> {
  const { bot } = ctx;
  // settle1 (enderAside.ts, asideKnobs.on): another at hand that swings while this one is out of reach is fought instead; the
  // pearl is the one fought last's.
  const seen = bot.entities[id]?.position?.clone() ?? null;
  const fought = await fightEnderman(ctx, id, { timeoutMs, aside: asideKnobs.on });
  const last = fought.target ?? id;
  const died = deathOf(bot, last);
  const at = died?.position ?? (last === id ? seen : (bot.entities[last]?.position?.clone() ?? seen));
  if (!(fought.killed || died) || !at || mustDropsNear(bot, at, 8).length === 0) return fought.text;
  const pickup = await pickUpMustDrops(ctx, at, { radius: 8, timeoutMs: 15000 });
  return `${fought.text}; ${mustWords(pickup) || "the pearl not picked up"}`;
}

/** settle1: the window after an enderman's swing in fight_close's shield fight (shield.ts fightMeleeWithShield's 700). */
const ASIDE_CLOSE_WINDOW_MS = 700;

/**
 * settle1 (enderAside.ts): fight_close's shield fight with an enderman (shield.ts fightWithShield), ended by 12r's `aside` for
 * another angry at the bot that swung at hand while the one fought was out of the sword's reach, and gone on with that one from
 * its swing (`swungAt`), within the reaction's time. cm4gc-02's fight_close: three reactions, each "it went out of reach after 1
 * hits" while the other struck from beside the shield.
 */
async function fightEndermenAtHand(ctx: ActionContext, id: number, weapon: string | null, timeoutMs: number, options: MeleeShieldOptions): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  watchEndermanSwings(bot);
  let current = id;
  let swungAt: number | undefined;
  let text = "";
  for (let round = 0; round < 6; round++) {
    const left = timeoutMs - (Date.now() - t0);
    if (left < 500) break;
    const aside = (): { id: number; name?: string } | null => {
      const mob = bot.entities[current];
      if (!mob) return null;
      const now = Date.now();
      const other = asideSwinger(entityInReach(bot, mob).ok, asideOthers(bot, current, (e) => entityInReach(bot, e).ok, (e) => endermanKnown(bot, e, now)), now, ASIDE_CLOSE_WINDOW_MS);
      return other === null ? null : { id: other, name: "enderman" };
    };
    const r = await fightWithShield(ctx, current, weapon, left, { ...options, aside, ...(swungAt !== undefined ? { swungAt } : {}) });
    text = r.text;
    if (r.aside === undefined) break;
    noteAside(bot, "fight_close", r.aside, current, bot.entities[current]);
    current = r.aside;
    swungAt = lastSwingOf(bot, current);
  }
  // The words the model reads stay the line's: the last fight's (12r's "struck from aside" of the fights before it, the trace's;
  // left as the last words only when the time ran out at a switch).
  return text;
}

/** 10l: an enderman in the overworld or the Nether (the End's are the End pack's fight, as the watcher's judge). */
function endermanHere(bot: Bot, name: string | undefined): boolean {
  const dimension = normalizeDimension(bot.game?.dimension);
  return name === "enderman" && (dimension === "overworld" || dimension === "the_nether");
}
