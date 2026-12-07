// Ownership: the door randomizer's Markdown report and spoiler log. Pure.

import type { DoorRandoResult, SpoilerEntry } from './types';

/** Format summary extraction & patch report in Markdown. */
export function formatReportMarkdown(res: DoorRandoResult): string {
    const skipCounts = new Map<string, number>();
    for (const s of res.skipped) {
        skipCounts.set(s.reason, (skipCounts.get(s.reason) ?? 0) + 1);
    }
    const noppedCount = res.extracted.reduce((n, e) => n + e.noppedPreps.length, 0);
    const lines: string[] = [
        `# Evermore Door Randomizer — Extraction Report`,
        '',
        `- Mode: **${res.chaos ? `Chaos (seed ${res.seed})` : 'Identity Extract (vanilla wiring)'}** · Pool: \`${res.pool}\` · Cross-act hygiene: \`${res.crossActFix}\``,
        `- Extension range: \`0x${res.extensionStartOffset.toString(16)}\` (\`$${res.extensionStartBus.toString(16).toUpperCase()}\`) .. \`0x${res.extensionEndOffset.toString(16)}\` (**${res.extensionBytesUsed}** bytes used, ${res.bankSkips} bank skips, ${res.oobSkips} OOB skips)`,
        `- Extracted doors: **${res.extracted.length}** (${res.verifiedSites} \`0x22\` sites patched → \`0x29 u24 0x00\`, ${noppedCount} inline preps NOPed)`,
        `- Relocated extension scripts: **${res.verifiedExtScripts}** · Skipped candidates: **${res.skipped.length}** (${res.skipped.filter((x) => x.reason === 'duplicate_branch_load_map').length} of them follow another edge's load_map) · Thread-shared sites owned by their trigger: **${res.threadShared}**`,
        ...(res.chaos ? [`- Chaos fixes: **${res.fixes.size}** arrivals fixed (${[...res.fixes.values()].filter((f) => f.landing).length} landings moved) · **${res.locked.length}** transitions kept vanilla, the choices below included (\`--no-fixes\` turns the fixes off)`] : []),
        ...(res.chaos ? [`- Kept vanilla by choice: **${res.excluded.filter((x) => x.kind === 'dog_only').length}** Dog-only doors (\`--shuffle-dog-doors\`), **${res.excluded.filter((x) => x.kind === 'boss_room').length}** boss-room doors (\`--shuffle-boss-rooms\`)`] : []),
        `- ROM Checksum: \`0x${res.checksum.checksum.toString(16).padStart(4, '0').toUpperCase()}\` (complement \`0x${res.checksum.complement.toString(16).padStart(4, '0').toUpperCase()}\`, valid=${res.checksum.valid})`,
        '',
    ];
    if (res.wiring) {
        lines.push(
            `## Chaos Pairing Summary`,
            `- Bidirectional 2-way pairs: **${res.wiring.coupledPairs.length}** (${res.wiring.coupledPairs.length * 2} exits)`,
            `- One-way shuffled exits: **${res.wiring.oneWayLinks.length}**`,
            '',
        );
    }
    if (skipCounts.size > 0) {
        lines.push('## Skipped Candidates', '| Reason | Count |', '|---|---:|');
        for (const [k, v] of [...skipCounts.entries()].sort((a, b) => b[1] - a[1])) {
            lines.push(`| \`${k}\` | ${v} |`);
        }
        lines.push('');
    }
    if (res.chaos && res.spoiler.length > 0) {
        lines.push(formatSpoilerMarkdown(res.seed, res.spoiler, res.wiring?.coupledPairs.length ?? 0, res.wiring?.oneWayLinks.length ?? 0));
    }
    return lines.join('\n');
}

/** Format human-readable Chaos Mode spoiler log in Markdown. */
export function formatSpoilerMarkdown(
    seed: number,
    entries: readonly SpoilerEntry[],
    coupledCount: number,
    oneWayCount: number,
): string {
    const lines: string[] = [
        `# Evermore Door Randomizer — Chaos Spoiler Log`,
        '',
        `- Seed: \`${seed}\``,
        `- Coupled 2-way pairs: **${coupledCount}** (${coupledCount * 2} doors — entering and returning puts you back where you started)`,
        `- One-way doors shuffled: **${oneWayCount}**`,
        '',
        '## Coupled 2-Way Pairs & One-Way Links',
        '| Exit Edge | From Room | Trigger | Vanilla Target | Randomized Target | Landing | Mode |',
        '|---:|---|---|---|---|---|---|',
    ];
    for (const s of entries) {
        const mode = s.bidirectional ? `2-way (return #${s.returnEdgeId})` : 'one-way';
        lines.push(
            `| #${s.exitEdgeId} | \`${s.fromRoomHex}\` ${s.fromRoomName} | \`${s.fromTrigger}\` | \`${s.vanillaToHex}\` ${s.vanillaToName} | \`${s.newToHex}\` ${s.newToName} | (${s.newTileX}, ${s.newTileY}) | ${mode} |`,
        );
    }
    return lines.join('\n') + '\n';
}
