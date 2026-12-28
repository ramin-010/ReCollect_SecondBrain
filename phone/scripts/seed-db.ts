// The part of the seed no route makes without AI, written straight into the dev database for one
// test account (named by email; refuses any other): two reviews due now, and what Kaaga says on Home.
// Run by seed.mjs, which feeds this file to the backend's own ts-node from inside backend/ (so the
// import below is the backend's database client) with SEED_EMAIL and SEED_NOTE (line | ask | none) set.
import { prisma } from './src/db/prisma';

const ALLOWED = new Set(['phone@recollect.local', 'phone-new@recollect.local']);

async function main() {
    const email = process.env['SEED_EMAIL'];
    const note = process.env['SEED_NOTE'] ?? 'line';
    if (!email || !ALLOWED.has(email)) throw new Error('seed-db only touches the phone app’s own test accounts');
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true, timezone: true } });
    const tz = user.timezone || 'Asia/Kolkata';
    // The account's local day as a date-only value, the way the day's rows are stored.
    const local = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const today = new Date(`${local}T00:00:00Z`);
    const yesterday = new Date(today.getTime() - 86_400_000);

    // The first reviews, put back to how the checks expect them: none done, one due today, one a day late, the rest tomorrow.
    const tomorrow = new Date(today.getTime() + 86_400_000);
    const first = await prisma.revision.findMany({ where: { userId: user.id, cycleNumber: 1 }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    for (const [i, r] of first.entries()) await prisma.revision.update({ where: { id: r.id }, data: { status: 'pending', completedAt: null, undo: undefined, scheduledFor: i === 0 ? today : i === 1 ? yesterday : tomorrow } });

    await prisma.buddyAsk.deleteMany({ where: { userId: user.id } });
    await prisma.buddyDay.deleteMany({ where: { userId: user.id } });
    if (note === 'none') return;
    const text = 'You said you’d renew the passport this week. Did the appointment get booked?';
    const step = await prisma.buddyDay.create({
        data: {
            userId: user.id,
            day: today,
            kind: 'night',
            model: 'seed',
            lines: ['morning', 'afternoon', 'evening'].map((slot) => ({ slot, text, form: 'question', lockOk: true })),
        },
    });
    if (note === 'ask') {
        const thread = await prisma.buddyThread.findFirst({ where: { userId: user.id, title: 'Walk every evening' }, select: { id: true } });
        await prisma.buddyAsk.create({
            data: {
                userId: user.id,
                threadId: thread?.id ?? null,
                text: 'Did you get your evening walk in yesterday?',
                answers: [
                    { label: 'Yes', meaning: 'done' },
                    { label: 'Not yesterday', meaning: 'skipped' },
                ],
                buddyDayId: step.id,
                fromAt: new Date(Date.now() - 3600_000),
                untilAt: new Date(Date.now() + 8 * 3600_000),
                state: 'open',
                lockOk: true,
            },
        });
    }
}

main()
    .then(() => prisma.$disconnect())
    .catch(async (err) => {
        console.error(err instanceof Error ? err.message : err);
        await prisma.$disconnect();
        process.exit(1);
    });
