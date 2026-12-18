// Test-mode simulation of the video editing pipeline. Nothing is edited for
// real; this drives the agents so the hub shows how they would work together.
// Each step is an async action, so a real agent can later replace any step.
import { route } from './world.js';
import { TEST_JOBS } from './config.js';

export const STAGES = ['Brief', 'Analyze', 'Clip', 'Swarm', 'Polish', 'QC', 'Sign-off', 'Post'];

export function startSim(ctx) {
  const { agents, world, wait } = ctx;
  const A = (id) => agents.get(id);
  const L = A('leader');
  const sector = world.sectors[0];

  const goHome = (a, status = 'Back to desk') => {
    const h = a.home;
    return a.walk(route(world, sector, a.pos, h.stand, a.laneOff), status).then(() => { a.faceTo(h.face); a.idle(); });
  };
  const goTo = (a, to, status) => a.walk(route(world, sector, a.pos, to, a.laneOff), status);
  const atDesk = async (a, sec, status) => {
    a.faceTo(a.home.face);
    a.log(status);
    await a.work(sec, status, ctx.clock);
  };

  async function runJob() {
    // Numbering carries on from the jobs saved last time.
    const jobN = ctx.jobCount + 1;
    const name = TEST_JOBS[(jobN - 1) % TEST_JOBS.length];
    const slug = `job-${String(jobN).padStart(2, '0')}`;
    const job = ctx.newJob(slug, `Test ${jobN}: ${name}`);

    ctx.stage(0);
    L.status = `New job: ${name}`;
    ctx.feed(L, `Received test job "${name}" and split it into tasks`);
    L.log(`Planned ${slug}: analyze, clip, titles, transitions, captions, color, QC, post`);
    const brief = ctx.note(L, `${slug}/brief.md`, [job]);

    // 1. Analyzer fetches the brief from the leader.
    const an = A('analyzer');
    await goTo(an, world.leaderSpot(0, 1), 'Going to the Group Leader for the brief');
    an.faceTo(L.pos); L.faceTo(an.pos);
    await wait(0.6);
    ctx.handoff(L, an, 'brief');
    await wait(0.8);
    L.status = 'Watching the floor';
    L.faceTo(L.home.face);
    await goHome(an);

    ctx.stage(1);
    await atDesk(an, 4.5, 'Scanning footage and logging scenes');
    const analysis = ctx.note(an, `${slug}/analysis.md`, [brief]);
    ctx.feed(an, `Logged scenes, speakers and best moments`);

    // 2. Hand the log to clipping.
    const cl = A('clipping');
    await goTo(an, cl.home.stand.clone().add(new world.V3(-1.1, 0, 0.3)), 'Taking the scene log to Snip');
    an.faceTo(cl.pos); cl.faceTo(an.pos);
    ctx.handoff(an, cl, 'scene log');
    await wait(0.8);
    goHome(an);

    ctx.stage(2);
    await atDesk(cl, 5, 'Cutting selects and the rough cut');
    const selects = ctx.note(cl, `${slug}/selects.md`, [analysis]);
    ctx.feed(cl, `Rough cut ready with selects`);

    // 3. Swarm: the whole crew heads to the leader at once to plan the polish pass.
    ctx.stage(3);
    const crew = ['clipping', 'titles', 'transitions', 'captions', 'color'].map(A);
    ctx.feed(L, 'Called the crew in for a swarm');
    ctx.clearLinks(); // everyone heads out to the leader: the handoff links from the last round go
    // Leave a beat apart so they file through the door one by one.
    await Promise.all(crew.map((a, i) => wait(i * 0.45).then(() => goTo(a, world.leaderSpot(i, crew.length), 'Heading to the Group Leader'))));
    crew.forEach((a) => { a.faceTo(L.pos); a.status = 'Swarm: planning the polish pass'; });
    L.status = 'Swarm: assigning the polish pass';
    for (const a of crew) {
      L.faceTo(a.pos);
      await wait(0.45);
      ctx.handoff(L, a, 'plan');
    }
    await wait(1.0);
    L.faceTo(L.home.face);
    L.status = 'Watching the floor';
    ctx.note(L, `${slug}/swarm-plan.md`, [selects], crew.map((a) => a.id));

    // 4. Everyone polishes in parallel.
    ctx.stage(4);
    const jobs = [
      ['titles', 4, 'Writing titles and lower thirds', 'titles.md', 'Titles and lower thirds placed'],
      ['transitions', 6, 'Timing transitions between cuts', 'transitions.md', 'Transitions set on every cut'],
      ['captions', 4.5, 'Transcribing and timing captions', 'captions.srt.md', 'Captions timed to every line'],
      ['color', 5.5, 'Matching shots and grading', 'grade.md', 'Shots matched and graded'],
    ];
    const outs = await Promise.all(jobs.map(async ([id, sec, status, file, done], i) => {
      const a = A(id);
      await wait(i * 0.45);
      await goHome(a);
      await atDesk(a, sec * (0.8 + Math.random() * 0.5), status);
      const n = ctx.note(a, `${slug}/${file}`, [selects]);
      ctx.feed(a, done);
      a.idle('Done, waiting');
      return n;
    }));
    wait(jobs.length * 0.45).then(() => goHome(cl, 'Back to desk'));

    // 5. Analyzer collects everything for QC.
    ctx.stage(5);
    for (const id of ['titles', 'transitions', 'captions', 'color']) {
      const a = A(id);
      await goTo(an, a.home.stand.clone().add(new world.V3(-1.1, 0, 0)), `Collecting from ${a.def.name}`);
      an.faceTo(a.pos);
      ctx.handoff(a, an, 'pass');
      await wait(0.4);
      a.idle();
    }
    await goHome(an);
    await atDesk(an, 3.5, 'Running the QC pass');
    const qc = ctx.note(an, `${slug}/qc.md`, outs);
    ctx.feed(an, 'QC passed: sync, captions and titles checked');

    // 6. Deliver to the leader for sign-off.
    ctx.stage(6);
    await goTo(an, world.leaderSpot(0, 1), 'Delivering to the Group Leader');
    an.faceTo(L.pos); L.faceTo(an.pos);
    ctx.handoff(an, L, 'QC report');
    await L.work(2.2, 'Reviewing and signing off', ctx.clock);
    ctx.commit(L, `Render ${slug} v1 (${name})`, [qc]);
    ctx.feed(L, `Signed off "${name}"`);
    goHome(an);

    // 7. Drop picks up the render and posts it to TikTok (simulated).
    ctx.stage(7);
    const tk = A('tiktok');
    await goTo(tk, world.leaderSpot(0, 1), 'Picking up the final render');
    tk.faceTo(L.pos); L.faceTo(tk.pos);
    ctx.handoff(L, tk, 'final render');
    await wait(0.6);
    L.status = 'Waiting for the next job';
    L.faceTo(L.home.face);
    await goHome(tk);
    await atDesk(tk, 4, 'Cutting 9:16, writing caption and hashtags');
    const post = ctx.note(tk, `${slug}/tiktok-post.md`, [qc]);
    tk.status = 'Posting to TikTok (simulated)';
    await wait(1.2);
    ctx.feed(tk, `Posted "${name}" to TikTok (simulated)`);
    tk.idle();
    ctx.finishJob(job);
  }

  (async () => {
    await wait(1.5);
    for (;;) {
      await runJob();
      await wait(3);
    }
  })();
}
