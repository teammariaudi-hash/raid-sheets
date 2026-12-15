'use strict';
// Loads a Warcraft Logs report and writes its events down again as combat log lines, so the same generator can read both.
// Only the columns that logparse.py looks at are filled in; the rest are zeros.
const REPORT = (() => {
  const HOST = 'forever', PARTS = 6;
  // Spends the signed-in person's own allowance and never falls back on the allowance of the app's owner.
  const INFO = `query Info($c: String!) @onlySpendUserPoints { reportData { report(code: $c) { title startTime endTime
    masterData { abilities { gameID name type } actors { id gameID name type petOwner } }
    fights { id encounterID size startTime endTime gameZone { id name } } } } }`;
  const PAGE = `query Page($c: String!, $s: Float, $e: Float) @onlySpendUserPoints { reportData { report(code: $c) {
    events(startTime: $s, endTime: $e, dataType: All, limit: 10000, includeResources: true) { data nextPageTimestamp } } } }`;
  const CLASS = { Mage: 1482, Druid: 1484, Hunter: 1485, Paladin: 1486, Priest: 1487, Rogue: 1488, Shaman: 1489, Warlock: 1490, Warrior: 1491 };
  const MISS = { 0: 'MISS', 3: 'ABSORB', 7: 'DODGE', 8: 'PARRY', 9: 'DEFLECT', 10: 'IMMUNE', 13: 'EVADE', 14: 'RESIST' };
  const AURA = { applybuff: ['APPLIED', 'BUFF'], refreshbuff: ['REFRESH', 'BUFF'], removebuff: ['REMOVED', 'BUFF'],
    applydebuff: ['APPLIED', 'DEBUFF'], applydebuffstack: ['APPLIED_DOSE', 'DEBUFF'], refreshdebuff: ['REFRESH', 'DEBUFF'],
    removedebuff: ['REMOVED', 'DEBUFF'], removedebuffstack: ['REMOVED_DOSE', 'DEBUFF'] };
  const RANGED = new Set([75, 5019, 2764, 2480, 7918, 7919]);          // Auto Shot, wand, Throw, Shoot bow/gun/crossbow
  const SHIELD = /^(Thorns|Fire Shield|Retribution Aura)$/;            // damage for being hit: not an attack of its own
  const WARLOCK_PETS = new Set([89, 416, 417, 1860, 1863, 11859, 17252]);

  // The code of a report link, or null. Other Warcraft Logs sites hold other games.
  function parse(text) {
    const m = text.trim().match(/^(?:https?:\/\/)?(?:([a-z]+)\.)?warcraftlogs\.com\/reports\/((?:a:)?[A-Za-z0-9]{16})(?![A-Za-z0-9])/);
    return m ? { host: m[1] || 'www', code: m[2] } : null;
  }

  const clean = s => String(s ?? '').replace(/[\u0000-\u001f"]/g, '').replace(/ {2,}/g, ' ').replace(/,(?! )/g, ', ').replace(/^[=+@-]+/, '');
  const two = n => String(n).padStart(2, '0');

  function writer(report) {
    const { startTime: zero, masterData: { abilities, actors }, fights } = report;
    const spell = new Map(abilities.map(a => [a.gameID, { name: '"' + clean(a.name) + '"', school: '0x' + (Number(a.type) || 0).toString(16) }]));
    const unit = new Map(actors.map(a => {
      // Real pets carry a long number of their own; totems and guardians have a creature id.
      const kind = a.type === 'Player' ? 'Player' : a.type === 'Pet' && (a.gameID > 900000 || WARLOCK_PETS.has(a.gameID)) ? 'Pet' : 'Creature';
      return [a.id, { kind, guid: kind === 'Player' ? `Player-0-${a.id}` : `${kind}-0-0-0-0-${a.gameID}-${a.id}`, owned: a.type === 'Pet',
        name: '"' + (kind === 'Player' ? clean(a.name).replace(/ /g, '-') + '-X-EU' : clean(a.name)) + '"' }];
    }));
    const NONE = { guid: '0000000000000000', name: 'nil', kind: '' }, NOSPELL = { name: '"Unknown"', school: '0x0' };
    const who = (id, inst) => {
      const u = id === -1 ? NONE : unit.get(id) || NONE;
      return (inst && u.kind === 'Creature' && !u.owned ? u.guid + '.' + inst : u.guid) + ',' + u.name + ',0x0,0x0';
    };
    const sp = id => spell.get(id) || NOSPELL, full = id => id + ',' + sp(id).name + ',' + sp(id).school;
    const zeros = n => ',0'.repeat(n), zone = new Map(fights.filter(f => f.gameZone).map(f => [f.id, f.gameZone]));
    let second = null, prefix = '';
    const stamp = ms => {
      const s = Math.floor(ms / 1000);
      if (s !== second) { const d = new Date(ms); second = s; prefix = `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.`; }
      return prefix + String(ms % 1000).padStart(3, '0') + '  ';
    };

    function damage(x, src, dst) {
      const id = x.abilityGameID, amt = x.amount || 0, over = x.overkill || 0, absorbed = x.absorbed || 0, hit = x.hitType, swing = id === 1;
      if (x.sourceID === -1 && id < 10) return `ENVIRONMENTAL_DAMAGE,${src},${dst}${zeros(19)},${clean(sp(id).name)},${amt + over},0,${over}`;
      const shield = SHIELD.test(clean(sp(id).name)), head = `,${src},${dst}`;
      if (!amt && !over && !(swing && absorbed)) {
        if (shield || x.tick && !absorbed) return null;
        const kind = absorbed ? 'ABSORB' : x.blocked ? 'BLOCK' : MISS[hit] || 'MISS';
        return swing ? `SWING_MISSED${head},${kind}` : `${x.tick ? 'SPELL_PERIODIC' : RANGED.has(id) ? 'RANGE' : 'SPELL'}_MISSED${head},${full(id)},${kind},nil,${absorbed}`;
      }
      const max = x.resourceActor === 2 ? x.maxHitPoints || 0 : 0;
      const tail = `,0,0,0,${max}${zeros(15)},${amt + over},0,${over || -1},0,${x.resisted || 0},${x.blocked || 0},${absorbed},${hit === 2 || hit === 5 || hit === 17 ? 1 : 'nil'},0,${hit === 15 ? 1 : 'nil'}`;
      return swing ? 'SWING_DAMAGE_LANDED' + head + tail
        : `${x.tick ? 'SPELL_PERIODIC_DAMAGE' : shield ? 'DAMAGE_SHIELD' : RANGED.has(id) ? 'RANGE_DAMAGE' : 'SPELL_DAMAGE'}${head},${full(id)}${tail}`;
    }
    function line(x) {
      const src = who(x.sourceID, x.sourceInstance), dst = who(x.targetID, x.targetInstance), id = x.abilityGameID, a = AURA[x.type];
      if (a) return `SPELL_AURA_${a[0]},${src},${dst},${full(id)},${a[1]}`;
      switch (x.type) {
        case 'damage': return damage(x, src, dst);
        case 'heal': return `SPELL_${x.tick ? 'PERIODIC_' : ''}HEAL,${src},${dst},${full(id)}${zeros(19)},${x.amount + (x.overheal || 0)},0,${x.overheal || 0},0,${x.hitType === 2 ? 1 : 'nil'}`;
        case 'cast': return id === 1 ? null : `SPELL_CAST_SUCCESS,${src},${dst},${full(id)}`;   // swings are listed as casts too
        case 'begincast': return `SPELL_CAST_START,${src},${dst},${full(id)}`;
        case 'absorbed': return `SPELL_ABSORBED,${who(x.attackerID, x.attackerInstance)},${dst},${full(x.extraAbilityGameID)},${src},${full(id)},${x.amount},0,nil`;
        case 'interrupt': return `SPELL_INTERRUPT,${src},${dst},${full(id)},${full(x.extraAbilityGameID)}`;
        case 'dispel': return `SPELL_DISPEL,${src},${dst},${full(id)},${full(x.extraAbilityGameID)}`;
        case 'resurrect': return `SPELL_RESURRECT,${src},${dst},${full(id)}`;
        case 'extraattacks': return `SPELL_EXTRA_ATTACKS,${src},${dst},${full(id)}`;
        case 'death': return `UNIT_DIED,${who(-1)},${dst},${x.feign ? 1 : 0}`;
        case 'encounterstart': { const z = zone.get(x.fight); return `ENCOUNTER_START,${x.encounterID},"${clean(x.name)}",${x.difficulty},${x.size},${z ? z.id : 0}`; }
        case 'encounterend': return `ENCOUNTER_END,${x.encounterID},"${clean(x.name)}",${x.difficulty},${x.size},${x.kill ? 1 : 0}`;
        case 'combatantinfo': {
          const me = unit.get(x.sourceID); if (!me) return null;
          const gear = (x.gear || []).map(g => `(${g.id},${g.itemLevel || 0},(${g.permanentEnchant || g.temporaryEnchant ? `${g.permanentEnchant || 0},${g.temporaryEnchant || 0},0` : ''}),(),())`);
          return `COMBATANT_INFO,${me.guid},0,${x.specID || 0},[],(),[${gear}],[${(x.auras || []).map(b => `${me.guid},${b.ability},1`)}]`;
        }
      }
      return null;
    }
    return {
      // Goes first: all spell names, and who owns which pet, totem or guardian.
      start: () => stamp(zero) + 'FROM_REPORT,1\n' + abilities.map(a => stamp(zero) + `SPELL_NAME,${a.gameID},${sp(a.gameID).name}\n`).join('') + actors.filter(a => a.type === 'Pet' && a.petOwner && unit.has(a.petOwner))
        .map(a => stamp(zero) + `SPELL_SUMMON,${who(a.petOwner)},${who(a.id)},0,"Summon",0x1\n`).join(''),
      page(events) {
        const out = []; let last;
        for (const x of events) {
          const t = stamp(zero + x.timestamp);
          if (x.fight !== last) { last = x.fight; const z = zone.get(last); if (z) out.push(`${t}ZONE_CHANGE,${z.id},"${clean(z.name)}",1\n`); }
          const l = line(x);
          if (l) out.push(t + l + '\n');
        }
        return out.join('');
      },
    };
  }

  // Gives back the report as a log file. progress gets a number from 0 to 1.
  async function load(code, progress) {
    const report = (await WCL.query(HOST, INFO, { c: code })).reportData.report;
    if (!report) throw new Error('Warcraft Logs could not find this report.');
    if (!report.fights || !report.fights.some(f => f.encounterID)) throw new Error('This report has no boss fights yet.');
    const w = writer(report), end = Math.max(...report.fights.map(f => f.endTime)) + 1, start = Math.min(...report.fights.map(f => f.startTime));
    const parts = Array.from({ length: PARTS }, () => []), at = Array(PARTS).fill(0), cut = i => Math.floor(start + (end - start) * i / PARTS);
    let failed = false;                           // one part failing stops the others, and their progress
    await Promise.all(parts.map(async (out, i) => {
      let s = cut(i); const e = cut(i + 1);
      while (s != null && s < e) {
        let ev;
        try { ev = (await WCL.query(HOST, PAGE, { c: code, s, e })).reportData.report.events; } catch (x) { failed = true; throw x; }
        if (failed) return;
        out.push(w.page(ev.data));
        s = ev.nextPageTimestamp;
        at[i] = s == null ? 1 : (s - cut(i)) / (e - cut(i));
        progress(at.reduce((a, b) => a + b) / PARTS);
      }
    }));
    return new File([w.start(), ...parts.flat()], 'report.txt');
  }
  return { parse, load, writer };
})();
