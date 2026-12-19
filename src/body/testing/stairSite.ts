// 6a: the place of r1 R187's stair death (server 1, 2026-11-19, 14.5 to 15.1 min), read on server 3
// (untouched there; the seed is the same on every server) by a spectator: x 6200..6220, y 38..66,
// z -7436..-7416 round the stair's top (6210, 63, -7423). Sand and sandstone over stone, an aquifer
// below (water at y 43 to 48 south of z -7428, at 54 to 57 north of z -7433) that turned the stair
// twice. Grass and other plants left out (air); bubble columns as water (they come back over the magma).

import type { Vec3Like } from "../../core/worldState";
import { sleep } from "./helpers";

export const STAIR_ORIGIN = { x: 6200, y: 38, z: -7436 };

export const STAIR_PALETTE: Record<string, string> = {
  "#": "stone", ".": "air", "g": "granite", "s": "sand", "S": "sandstone", "w": "water", "d": "diorite", "a": "andesite", "D": "dirt", "G": "gravel", "^": "grass_block", "c": "coal_ore", "o": "copper_ore", "M": "magma_block", "i": "iron_ore", "l": "lapis_ore"
};

/** Layer by layer from y 38 up; in each, the rows from z -7436 (north) to -7416, each x 6200 to 6220. */
export const STAIR_LAYERS: string[][] = [
  // y 38
  ["#################DDDD", "#####################", "#####################", "#####################", "#####################", "#######GGG######dd###", "######GGGG#####dddddd", "######GGGG#####dddddd", "######GGG######dddddd", "################ddddd", "################ddddd", "################ddddd", "#################ddoo", "##################doo", "###################gg", "##################ggg", "##################ggg", "##############w#####g", "####GG#wwwwwwww######", "###GGGwwwwwwww#######", "###GGGwwwwwwww#######"],
  // y 39
  ["###############DDDDDD", "##################DDD", "##########G##########", "#########GGG#########", "#######GGGGG#########", "######GGGGG###dddddd#", "######GGGGG###ddddddd", "#####GGGGGG###ddddddd", "#####GGGGG#####dddddd", "#####GGGG######dddddd", "#####GG########dddddd", "################ddddo", "#################ddoo", "##################doo", "###################dd", "####################d", "#####################", "#####################", "##########ww#########", "####GGwwwwww#########", "###GGGwwwwww#########"],
  // y 40
  ["###############DDDDDD", "#################DDDD", "##########G##########", "#########GGG#########", "#######GGGGG#########", "######GGGGG###ddddddd", "#####GGGGGG###ddddddd", "#####GGGGGG###ddddddd", "#####GGGGG####ddddddd", "####GGGGG######dddddd", "####GGGG#######dddddd", "################ddddo", "################ddddo", "#################dddd", "###################dd", "####################d", "#####################", "#####################", "###########w#########", "######wwwwww#########", "######wwwww##########"],
  // y 41
  ["###############DDDDDD", "###############GGGD##", "###############GG####", "###############G###g#", "#######GGG###########", "######GGGGG####dddddd", "######GGGGG####dddddd", "#####GGGGG#####dddddd", "#####GGGGG#####dddddd", "####GGGGG######dddddd", "####GGGG#######dMiidd", "################dMidd", "###############MMMddd", "#################dddd", "###################dd", "####################d", "##############i######", "#########i####i######", "##########i##########", "#########www#########", "######wwwww##########"],
  // y 42
  ["##############GGGGGgg", "##############GGGGGgg", "##############GGGGggg", "##############GGGgggg", "##############GG#gggw", "#######GGG#######dggw", "######GGGG######dddww", "######GGG######dddwww", "######GGG######dddwww", "#####GGG#######dddwwd", "#####G##########MMddd", "###############MMdddd", "###############MMdddd", "##################ddd", "###################dd", "####################d", "#############i#######", "#############i#######", "#####################", "#####################", "#######wwww##########"],
  // y 43
  ["##############GGGGGcc", "##############GGGGGcg", "##############GGGGggg", "##############GGGgggg", "##############GGggggg", "#################gggw", "#################gdww", "#################dwww", "################dwwww", "################wwwwd", "###############wwwwdd", "###############wwwwdd", "################wwddd", "###################dd", "####################d", "#####################", "###wwwwwwww##########", "##wwwwwwwww##########", "#wwwwwwwwwww#########", "#wwwwwwwwww####www###", "#wwwwwwwwwww##wwwww#g"],
  // y 44
  ["###############GGGGcc", "###############GGGgcg", "###############GGgggg", "###############Gggggg", "################ggggg", "#################gggg", "#################ggww", "##################www", "#################wwww", "################wwwwd", "###############wwwwdd", "##############wwwwwdd", "#############wwwww#dd", "#############wwww###d", "###########wwwww#####", "##########wwwwww#####", "###wwwwwwwwwwww####g#", "##wwwwwwwwwwwwwww##gg", "#wwwwwwwwwwwwwwwww#gg", "#wwwwwwwwwwwwwwwwwwgg", "wwwwwwwwwwwwwwwwwwwgg"],
  // y 45
  ["################ggggg", "################ggggg", "################ggggg", "################ggggg", "################ggggg", "################ggggg", "#################gggg", "##################ggg", "#################w#w#", "################www##", "###############wwww##", "###############www###", "#############wwwwwddd", "#############wwww#dd#", "###########wwwww#####", "##########wwwwww###gg", "###wwwwwwwwwwwww##ggg", "##wwwwwwwwwwwwwww#ggg", "#wwwwwwwwwwwwwwwwwggg", "#wwwwwwwwwwwwwwwwwwgg", "#wwwwwwwwwwwwwwwwwwgg"],
  // y 46
  ["################ggggg", "################ggggg", "################ggggg", "################ggggg", "################ggggg", "#################gggg", "#################gggg", "################d#gg#", "################ddd##", "c###############dddd#", "################wdddd", "###############wwdddd", "ggg###########wwwdddd", "ggg##########www#dddd", "gggg########wwww#dddd", "#gggg#####wwwww###ddd", "gggggwwwwwwwwwww#ggdd", "gggwwwwwwwwwwwwwwgggd", "#gwwwwwwwwwwwwwwwwggg", "##wwwwwwwwwwwwwwwwwgg", "#wwwwwwwwwwwwwwwwwwgg"],
  // y 47
  ["aa##############ggggg", "aa###############gggg", "a################gggg", "################ggggg", "#################gggg", "##################ggg", "###############ddd###", "##############ddddd##", "##############dddddd#", "###############dddddd", "gg###########D#dddddd", "gggg###########dddddd", "gggg############ddddd", "Dgggg###########ddddd", "DDDggg##########ddddd", "DDDggg###########dddd", "ggggggg##wwwwww##gddd", "ggggggg#wwwwwwww#ggdd", "ggggggwwwwwwwwwwwggdd", "ggggggwwwwwwwwwwwwggd", "#gggwwwww####wwwwwwgg"],
  // y 48
  ["aaa##############gggg", "aaa###############ggg", "aaa###############ggg", "a#################ggg", "##################ggg", "###############dd####", "##############ddddd##", "##############dddddd#", "###########DDDddddddd", "gg#########DDDDdddddd", "ggg########DDDDDddddd", "gggg########DDDDddddd", "ggggg########DDDDdddd", "DDDgg##########DDdddd", "DDDDDg##########ddddd", "DDDDDgg#########ddddd", "DDDDggg##########dddd", "ggggggg###wwwww###ddd", "ggggggg##wwwwwww##gdd", "ggggggg#####wwww##gdd", "#gggggg#######www#ggg"],
  // y 49
  ["aaaa###############gg", "aaaa#################", "aaaa#ggg#############", "aa##ggggg############", "####ggggg############", "####ggggg######dd####", "#####gggg#####ddddd##", "#####gggg#DDD#dddddd#", "g####gggg#DDDDDdddddd", "ggg####g##DDDDDDddddd", "gggg##ggg##DDDDDDdddd", "ggggg#ggg##DDDDDDdddd", "Dgggg#######DDDDDDddd", "DDDDgg########DDDDddd", "DDDDDgg########DDDddd", "DDDDDDg#########ddddd", "DDDDDgg##########dddd", "ggggggg###########ddd", "ggggggg###########ddd", "gggggggg###########dd", "gggggggg############d"],
  // y 50
  ["aaaa#ggww############", "aaaagggwg############", "aaaaggggg############", "aa#ggggggg###########", "###ggggggg###########", "###ggggggg###########", "####gggggg#####ddd###", "####ggggggDDD#ddddd##", "g###ggggggDDDDDdddddd", "ggg##gggggDDDDDDddccd", "gggg#ggggg#DDDDDDdccd", "gggggggggg#DDDDDDdcdd", "gggggggggg##DDDDDDddd", "DDDDgggggg####DDDDddd", "DDDDDgggg######DDDddd", "DDDDDDg#########ddddd", "DDDDDgg##########dddd", "ggggggg###########ddd", "ggggggg###########ddd", "gggggggg###########dd", "gggggggg############d"],
  // y 51
  ["aaa#ggwww############", "aaagggwww############", "aaaggggwww###########", "a##ggggwww###########", "###gggggwgg##########", "###gggggggg##########", "###gggggggg##########", "###gggggggg#####dd###", "aaaagggggggDDD#ddddd#", "aaaaaggggggDDDDddccc#", "aaaaaggggggDDDDDdcccd", "aaaaagggggg#DDDDddccd", "aaaaggggggg##DDDDddcc", "aaaaggggggg####DDdddd", "DDDDaggggg######ddddd", "DDDDaggggg#######dddd", "aDaaggg###########ddd", "aaaaggg############dd", "aaagggg############dd", "aaagggg#############d", "aaggggg##############"],
  // y 52
  ["aa##ggwww#########ddD", "aa#gggwwwg#########dd", "a##ggggwww###########", "##gggggwwwg##########", "##gccggwwwg##########", "##acccggggg##########", "#aaacccgggg##########", "aaaacccgggg##########", "aaaaagggggg##########", "aaaaaaggggg######dd##", "aaaaaaggggg##D###dccd", "aaaaaaggggg######ddcd", "aaaaagggggg######ddcc", "aaaaagggggg######dddd", "aaaaagggggg######dddd", "aaaaaggggg########ddd", "aaaaaggggg#########dd", "aaaaagg############dd", "aaaaggg#############d", "aaaaggg##############", "aaaaggg##############"],
  // y 53
  ["aaa#ggggg####ddwwwwwD", "###ggggggg####wwwwwww", "###ggggwwg#####wwwwwd", "##ggggggwwg##########", "##accgggggg##########", "#aacccggggg##########", "aaaacccgggg##########", "aaaacccgggg##########", "aaaaaaggggg##########", "aaaaaaggggg##########", "aaaaaaggggg##########", "aaaaaaggggg##########", "aaaaaalgggg########d#", "aaaaaaggggg##########", "aaaaaaggggg##########", "aaaaaagggg###########", "aaaaaggggg###########", "aaaaag###############", "aaaaag###############", "aaaag#############GG#", "aaaa##############GGG"],
  // y 54
  ["aaaaaaag###wwwwwwwwwD", "aa#gggggg##wwwwwwwwww", "###ggggggg#wwwwwwwwww", "##aagggggg########w##", "#aaaagggggg##########", "aaaaagggggg##########", "aaaaagggggg##########", "aaaaaaggggg##########", "aaaaaaggggg##########", "aaaaaaggggg##########", "aaaaaaggggg##########", "aaaaaallggg##########", "aaaaaallggg##########", "aaaaaaggggg##########", "aaaaaaggggg##########", "aaaaaagggg###########", "aaaaaaggg##########DD", "aaaaag###########DDDD", "aaaaa############DDD#", "aaSS##############DG#", "aSSa#############GGGG"],
  // y 55
  ["aaaaaawwwwwwwwwwwwwww", "aaa#ggwwwwwwwwwwwwwww", "####ggggwwwwwwwwwwwwd", "##aagggggg###########", "#aaaaggggg###########", "aaaaaggggg###########", "aaaaaggggg###########", "aaaaaggggg###########", "aaaaaagggg###########", "aaaaaagggg###########", "aaaaaagggg###########", "aaaaaaglgg###########", "aaaaaagagg###########", "aaaaaaaaagg##########", "aaaaaaaaaag##########", "aaaaaaaaaag########DD", "aaaaagaaag#######DDDD", "Saaaadg##########DDDD", "aaaaddd#S#S#####DDDDD", "SSSSSddSSSSS###DDDDDD", "SSSSddSSSSSSSS#DDDDG#"],
  // y 56
  ["aaaaaawwwwwwwwwwdddDw", "aaa###wwwwwwwwwwwwwwD", "#####gggwwwwwwww#dddd", "####ggggg############", "##aaggggg############", "#aaSSSSgg############", "#aaaSSSSS############", "aaaaSSSSS############", "aacaaSSSS############", "acaaaSSS#############", "ccaaaSSSg############", "aaaaaSSSS########S###", "aaaaaSSSSa######SSSSS", "aaaaaSSSSag###SSSSSS#", "aaaaaSSSSSaa##SSSSS##", "aaaaaSSSSaaaSSSSSSSDD", "SaaaaSSSaaaaSSSSSSDDD", "SSSSSSaaSSSSSSSSSSDDD", "SSSSSddSSSSSSSSSSSDDD", "SSSSSSSSSSSSSSSSSSDDD", "SSSSSSSSSSSSSSSSSSDD#"],
  // y 57
  ["aaaaaaww####ddddddDDw", "aa####wwwwwww#dddddDD", "########www#######ddd", "#####################", "S###S#####SSS########", "SSSSSSS###SSSS#######", "SSSSSSSSSSSSS########", "SSSSSSSSSSSSS########", "SSSSSSSSSSSSS########", "SSSSSSSSSSSSSSSS#####", "SSSSSSSSSSSSSSSSS#cc#", "SSSSSSSSSSSSSSSSSSScc", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS"],
  // y 58
  ["aaa##########dddddDww", "#################ddDw", "##################DdD", "S####################", "SSSS######SS#########", "SSSSSSSSSSSSS########", "SSSSSSSSSSSSS########", "SSSSSSSSSSSSS########", "SSSSSSSSSSSS#########", "SSSSSSSSSSSSSSS##cc##", "SSSSSSSSSSSSSSSSScccc", "SSSSSSSSSSSSSSSSSSScS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSSSSSSSSSSSSSS", "SSSSSSSSsSsSSSSSSSSSS", "SSssSSSsssssSSSSSSSSS", "SssSSSssssssssSSSSSSS"],
  // y 59
  ["DDDDDDDD#D#######DDww", "DD#DDDD##########DDDw", "##D##D############DDD", "SSS#################D", "SSSSSSSSSSSS######D##", "SSSSSSSSSSSSS######DD", "SSSSSSSSSSSS#######D#", "SSSSSSSSSSSS#########", "SSSSSSSSSSSS#########", "SSSSSSSSSSSSSS###DcD#", "SSSSSSSSSSSSSSSSScDDD", "SSSSSSSSSSSSSSSSSsDDs", "SSSSSSSSSSSSSSSSsssss", "SSSSSSSSSSSSSSsssssss", "SSSSSSSSSSSSSSsssssss", "SSSSSSSSSSSSsssssssss", "SSSSSSSSSSSSsssssssss", "sSSSSSSSsssssssssssss", "SSSSSSSssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss"],
  // y 60
  ["DDDDDDDDDDDDDDDDGGwww", "DDDDDDDDDDDDDDDDGGGww", "DDDDDDDDDDDDDDDDGGGGG", "ssssDDDDssDDDDDGGGGGG", "SSSsDsssssssDDDDGGGGG", "SSSsssssssssDDDDGGGGG", "SSSSssssssssDDDDGGGGG", "SSSSssssssssDDDDDGGG#", "SSSSSsssssssDDDDDDDDG", "SSSSSssssssssssssDDDD", "SSSSSssssssssssssDDDD", "SSSSSssssssssssssDDDs", "SSSSSssssssssssssssss", "SSSSSssssssssssssssss", "SSSSSssssssssssssssss", "SSSSSssssssssssssssss", "sSSSSssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss"],
  // y 61
  ["DDDDDDDDDDDDDDDDGGwww", "DDDDDDDDDDDDDDDDGGGww", "DDDDDDDDDDDDDDDDGGGGw", "DDDDDDDDssDDDDDGGGGGG", "ssssDssssssDDDDDGGGGG", "ssssssssssssDDDDGGGGG", "ssssssssssssDDDDGGGGG", "ssssssssssssDDDDDGGGG", "ssssssssssssssssDDDDG", "sssssssssssssssssDDDD", "sssssssssssssssssDDDD", "sssssssssssssssssssDs", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss"],
  // y 62
  ["^^^^^^^^^^^^^^^^Gwwww", "^^^^^^^^^^^^^^^^Gwwww", "D^^^^^^^^^^^^^^^GGwww", "DD^^^^^^^^^^^^^GGGGGw", "ssss^^s^^^^^^^^^GGGGG", "ssssssssssss^^^^GGGGG", "ssssssssssss^^^^GGGGG", "ssssssssssss^^^^^GGGG", "sssssssssssssss^^^^^G", "sssssssssssssssss^^^s", "sssssssssssssssss^^^s", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssssssssssssssss", "sssssssswwsssssssssss", "ssssssswwwwssssssssss", "wwwwwwwwwwwwsssssssss", "wwwwwwwwwwwwwwsssssss"],
  // y 63
  [".....................", ".....................", "^....................", "^^...................", "ss^..................", "sss..................", "ssss.................", "ssss................G", "sssss...............s", "sssss...............s", "sssss................", "sssss................", "sssss................", "sssss................", "sssss................", "sssss................", "sssss................", ".....................", ".....................", ".....................", "....................."],
  // y 64
  [".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", "....................."],
  // y 65
  [".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", "....................."],
  // y 66
  [".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", ".....................", "....................."],
];


export type Cmd = (command: string) => Promise<string>;

/** Where the place is rebuilt for the tests: its north-west bottom corner (6200, 38, -7436) here, in the sky. */
export const STAIR_SITE: Vec3Like = { x: 7790, y: 138, z: 7790 };

/** A cell of the place (in the run's coordinates) at the site. */
export function stairAt(p: Vec3Like, site: Vec3Like = STAIR_SITE): Vec3Like {
  return { x: p.x - STAIR_ORIGIN.x + site.x, y: p.y - STAIR_ORIGIN.y + site.y, z: p.z - STAIR_ORIGIN.z + site.z };
}

const SIZE = { x: STAIR_LAYERS[0][0].length, y: STAIR_LAYERS.length, z: STAIR_LAYERS[0].length };
/** Air over the place up to this many above its top layer (the sky), and barriers round it all. */
const HEADROOM = 4;

async function fill(cmd: Cmd, lo: Vec3Like, hi: Vec3Like, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await cmd(`execute in minecraft:overworld run fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

function shell(site: Vec3Like): { lo: Vec3Like; hi: Vec3Like } {
  return { lo: { x: site.x - 1, y: site.y - 1, z: site.z - 1 }, hi: { x: site.x + SIZE.x, y: site.y + SIZE.y + HEADROOM, z: site.z + SIZE.z } };
}

/** The place block by block (runs along x in one fill), barriers round it and under it, the sky open over it. */
export async function buildStairSite(cmd: Cmd, site: Vec3Like = STAIR_SITE): Promise<void> {
  const { lo, hi } = shell(site);
  await cmd(`execute in minecraft:overworld run forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  await fill(cmd, lo, hi, "minecraft:barrier outline");
  await fill(cmd, { x: lo.x, y: hi.y, z: lo.z }, hi, "minecraft:air");
  await fill(cmd, { x: site.x, y: site.y + SIZE.y, z: site.z }, { x: site.x + SIZE.x - 1, y: hi.y - 1, z: site.z + SIZE.z - 1 }, "minecraft:air");
  for (const [i, layer] of STAIR_LAYERS.entries()) {
    for (const [j, row] of layer.entries()) {
      let start = 0;
      for (let k = 1; k <= row.length; k++) {
        if (k < row.length && row[k] === row[start]) continue;
        await fill(cmd, { x: site.x + start, y: site.y + i, z: site.z + j }, { x: site.x + k - 1, y: site.y + i, z: site.z + j }, `minecraft:${STAIR_PALETTE[row[start]]}`);
        start = k;
      }
    }
  }
}

/** Everything taken down again: the entities in it killed, its cells and barriers air. */
export async function clearStairSite(cmd: Cmd, site: Vec3Like = STAIR_SITE): Promise<void> {
  const { lo, hi } = shell(site);
  await cmd(`execute in minecraft:overworld run kill @e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=${hi.x - lo.x},dy=${hi.y - lo.y + 10},dz=${hi.z - lo.z}]`).catch(() => undefined);
  await fill(cmd, lo, hi, "minecraft:air").catch(() => undefined);
  await cmd(`execute in minecraft:overworld run forceload remove ${lo.x} ${lo.z} ${hi.x} ${hi.z}`).catch(() => undefined);
}
