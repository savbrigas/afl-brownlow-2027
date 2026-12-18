export function mergeCrowdRowsWithSelf(
  crowdRows = [],
  currentPlayerId = "",
  selfRow = null
) {
  const list = Array.isArray(crowdRows) ? [...crowdRows] : [];
  if (!selfRow) return list;
  const selfId = currentPlayerId || selfRow.playerId || "__self__";
  const idx = list.findIndex((r) => r.playerId === selfId);
  const normalized = { ...selfRow, playerId: selfId };
  if (idx >= 0) {
    // Prefer richer live selfRow fields if cloud row hasn't synced detail yet
    list[idx] = { ...list[idx], ...normalized };
  } else {
    list.push(normalized);
  }
  return list;
}

export function extractRowStage(row, mode = "tries") {
  if (!row) return null;
  if (!row.won) return "miss";
  if (mode === "hops") {
    if (typeof row.hops === "number" && row.hops > 0) return row.hops;
    const m = String(row.summary || "").match(/(\d+)\s*hop/i);
    return m ? Number(m[1]) : null;
  }
  if (typeof row.tries === "number" && row.tries > 0) return row.tries;
  if (typeof row.guesses === "number" && row.guesses > 0) return row.guesses;
  if (Array.isArray(row.guesses) && row.guesses.length > 0) {
    return row.guesses.length;
  }
  const s = String(row.summary || "");
  const clueMatch = s.match(/Clue\s*(\d+)/i);
  if (clueMatch) return Number(clueMatch[1]);
  const slashMatch = s.match(/^(\d+)\s*\//);
  if (slashMatch) return Number(slashMatch[1]);
  return null;
}

export function calcStageDistribution(
  rows = [],
  { maxStages = 6, mode = "tries", labelPrefix = "Guess", missLabel = "Missed" } = {}
) {
  const counts = {};
  for (let i = 1; i <= maxStages; i += 1) counts[i] = 0;
  counts.miss = 0;

  let total = 0;
  rows.forEach((r) => {
    const st = extractRowStage(r, mode);
    if (st === "miss") {
      counts.miss += 1;
      total += 1;
    } else if (typeof st === "number" && st >= 1 && st <= maxStages) {
      counts[st] += 1;
      total += 1;
    }
  });

  const buckets = [];
  for (let i = 1; i <= maxStages; i += 1) {
    const c = counts[i] || 0;
    const lbl =
      mode === "hops"
        ? `${i} ${i === 1 ? "Hop" : "Hops"}`
        : `${labelPrefix} ${i}`;
    buckets.push({
      key: i,
      label: lbl,
      count: c,
      pct: total > 0 ? Math.round((c / total) * 100) : 0,
    });
  }
  buckets.push({
    key: "miss",
    label: missLabel,
    count: counts.miss,
    pct: total > 0 ? Math.round((counts.miss / total) * 100) : 0,
  });

  const maxCount = buckets.reduce((m, b) => Math.max(m, b.count), 0);
  return { total, buckets, maxCount };
}

export function calcHitMaskStats(rows = [], slotCount = 10) {
  const slotCounts = Array(slotCount).fill(0);
  let sampleSize = 0;
  rows.forEach((r) => {
    if (!Array.isArray(r?.hm) || r.hm.length < slotCount) return;
    sampleSize += 1;
    for (let i = 0; i < slotCount; i += 1) {
      if (r.hm[i]) slotCounts[i] += 1;
    }
  });
  const slotPcts = slotCounts.map((c) =>
    sampleSize > 0 ? Math.round((c / sampleSize) * 100) : null
  );
  return { sampleSize, slotCounts, slotPcts };
}

export function calcPickOptionStats(rows = [], roundCount = 10, optionKeys = ["A", "B"]) {
  const byRound = Array.from({ length: roundCount }, () => {
    const counts = {};
    optionKeys.forEach((k) => {
      counts[String(k)] = 0;
    });
    return { total: 0, counts, pcts: {} };
  });

  let sampleSize = 0;
  rows.forEach((r) => {
    let arr = null;
    if (Array.isArray(r?.picks) && r.picks.length >= roundCount) {
      arr = r.picks;
    } else if (Array.isArray(r?.answers) && r.answers.length >= roundCount) {
      arr = r.answers.map((a) =>
        a && typeof a === "object"
          ? a.side !== undefined
            ? a.side
            : a.pickedIdx
          : a
      );
    }
    if (!arr) return;
    sampleSize += 1;
    for (let i = 0; i < roundCount; i += 1) {
      const k = String(arr[i]);
      if (Object.prototype.hasOwnProperty.call(byRound[i].counts, k)) {
        byRound[i].counts[k] += 1;
        byRound[i].total += 1;
      }
    }
  });

  byRound.forEach((rd) => {
    optionKeys.forEach((k) => {
      const sk = String(k);
      rd.pcts[sk] =
        rd.total > 0 ? Math.round((rd.counts[sk] / rd.total) * 100) : null;
    });
  });

  return { sampleSize, byRound };
}

function readCellName(cell) {
  if (!cell) return "";
  if (typeof cell === "string") return cell.trim();
  if (typeof cell === "object" && typeof cell.p === "string") {
    return cell.p.trim();
  }
  return "";
}

export function calcGridCellStats(rows = [], myCells = [], currentPlayerId = "") {
  const validRows = rows.filter(
    (r) => Array.isArray(r?.cells) && r.cells.length >= 9
  );
  const totalSample = validRows.length;
  const otherRows = validRows.filter(
    (r) => !currentPlayerId || r.playerId !== currentPlayerId
  );

  const cells = Array.from({ length: 9 }, (_, idx) => {
    const freq = new Map();
    let totalFilled = 0;
    validRows.forEach((r) => {
      const nm = readCellName(r.cells[idx]);
      if (!nm) return;
      totalFilled += 1;
      freq.set(nm, (freq.get(nm) || 0) + 1);
    });

    const myName = readCellName(myCells[idx]);
    let myMatchOthers = 0;
    if (myName) {
      otherRows.forEach((r) => {
        if (readCellName(r.cells[idx]) === myName) myMatchOthers += 1;
      });
    }
    const myTotalCount = myName ? freq.get(myName) || 0 : 0;
    const myPickPct =
      totalSample > 0 && myName
        ? Math.round((myTotalCount / totalSample) * 100)
        : null;

    const topPicks = Array.from(freq.entries())
      .map(([name, count]) => ({
        name,
        count,
        pct: totalSample > 0 ? Math.round((count / totalSample) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 5);

    return {
      totalFilled,
      myName,
      myMatchOthers,
      myPickPct,
      topPicks,
    };
  });

  return { totalSample, otherPlayersCount: otherRows.length, cells };
}

export function calcUmpireVoteConsensus(rows = []) {
  const maps = [new Map(), new Map(), new Map()]; // 3v, 2v, 1v
  let sampleSize = 0;

  rows.forEach((r) => {
    let v3 = "";
    let v2 = "";
    let v1 = "";
    if (Array.isArray(r?.votes) && r.votes.length === 3) {
      [v3, v2, v1] = r.votes;
    } else if (r?.picks && typeof r.picks === "object") {
      v3 = r.picks.v3 || "";
      v2 = r.picks.v2 || "";
      v1 = r.picks.v1 || "";
    }
    if (!v3 && !v2 && !v1) return;
    sampleSize += 1;
    [v3, v2, v1].forEach((nm, i) => {
      const clean = String(nm || "").trim();
      if (clean) maps[i].set(clean, (maps[i].get(clean) || 0) + 1);
    });
  });

  const slots = [3, 2, 1].map((pts, i) => {
    const top = Array.from(maps[i].entries())
      .map(([name, count]) => ({
        name,
        count,
        pct: sampleSize > 0 ? Math.round((count / sampleSize) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 3);
    return { pts, top };
  });

  return { sampleSize, slots };
}
