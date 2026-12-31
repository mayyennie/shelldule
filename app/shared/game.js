/*
 * The fun side: companions, treats, outfits, themes, levels and achievements.
 * Shared by the main process (require) and the windows (<script>, as window.LCGame).
 */
(function (root, factory) {
  const Plan = typeof module === 'object' && module.exports ? require('./plan.js') : root.LCPlan;
  const mod = factory(Plan);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else root.LCGame = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Plan) {
  'use strict';

  const PETS = {
    cat: { label: 'Kitty', name: 'Mochi', favorite: 'fish', blurb: 'Curious, cuddly and great at naps.' },
    dog: { label: 'Puppy', name: 'Biscuit', favorite: 'bone', blurb: 'Always happy to see you.' },
    rabbit: { label: 'Bunny', name: 'Clover', favorite: 'carrot', blurb: 'Soft, gentle and a little bouncy.' },
    turtle: { label: 'Turtle', name: 'Pebble', favorite: 'strawberry', blurb: 'Slow and steady wins the day.' },
    penguin: { label: 'Penguin', name: 'Pip', favorite: 'icecream', blurb: 'Cool under pressure, warm at heart.' },
  };
  const PET_ORDER = ['cat', 'dog', 'rabbit', 'turtle', 'penguin'];
  // You pick two companions when you start. The others join later as mystery friends.
  const START_PETS = 2;
  // Colour designs for each companion (drawn in sprites.js). The first is the default.
  // The first three are free to pick; the last two are special skins you earn with achievements.
  const PET_DESIGNS = {
    cat: ['calico', 'peach', 'lilac', 'midnight', 'ginger'],
    dog: ['caramel', 'shiba', 'choco', 'dalmatian', 'husky'],
    rabbit: ['sakura', 'cream', 'dutch', 'cocoa', 'snow'],
    turtle: ['mint', 'strawberry', 'honey', 'galaxy', 'ocean'],
    penguin: ['navy', 'sky', 'rose', 'emperor', 'gold'],
  };
  const FREE_SKINS = 3;
  const SKINS = {
    'cat/midnight': 'Midnight', 'cat/ginger': 'Ginger',
    'dog/dalmatian': 'Dalmatian', 'dog/husky': 'Husky',
    'rabbit/cocoa': 'Cocoa', 'rabbit/snow': 'Snowdrop',
    'turtle/galaxy': 'Galaxy shell', 'turtle/ocean': 'Ocean shell',
    'penguin/emperor': 'Emperor', 'penguin/gold': 'Golden',
  };
  /** Free to pick, or a special skin you've earned? */
  const skinFree = (pet, design) => (PET_DESIGNS[pet] || []).indexOf(design) > -1 && PET_DESIGNS[pet].indexOf(design) < FREE_SKINS;

  const TREATS = {
    cookie: { name: 'Cookie', start: true },
    strawberry: { name: 'Strawberry', start: true },
    carrot: { name: 'Carrot', start: true },
    fish: { name: 'Fish', start: true },
    bone: { name: 'Bone biscuit', start: true },
    onigiri: { name: 'Onigiri' },
    cupcake: { name: 'Cupcake' },
    boba: { name: 'Bubble tea' },
    dango: { name: 'Dango' },
    cake: { name: 'Strawberry cake' },
    icecream: { name: 'Ice cream' },
    orange: { name: 'Mandarin' },
    taiyaki: { name: 'Taiyaki' },
    pudding: { name: 'Pudding' },
    donut: { name: 'Donut' },
    macaron: { name: 'Macaron' },
  };

  const OUTFITS = {
    partyhat: { name: 'Party hat', slot: 'head' },
    crown: { name: 'Crown', slot: 'head' },
    gradcap: { name: 'Graduation cap', slot: 'head' },
    flowercrown: { name: 'Flower crown', slot: 'head' },
    beanie: { name: 'Cosy beanie', slot: 'head' },
    cap: { name: 'Baseball cap', slot: 'head' },
    wizardhat: { name: 'Wizard hat', slot: 'head' },
    flowerclip: { name: 'Flower clip', slot: 'head' },
    headphones: { name: 'Headphones', slot: 'head' },
    sweatband: { name: 'Sweatband', slot: 'head' },
    roundglasses: { name: 'Round glasses', slot: 'face' },
    sunglasses: { name: 'Sunglasses', slot: 'face' },
    scarf: { name: 'Scarf', slot: 'neck' },
    bandana: { name: 'Bandana', slot: 'neck' },
    bowtie: { name: 'Bow tie', slot: 'neck' },
    tie: { name: 'Office tie', slot: 'neck' },
    bow: { name: 'Ribbon bow', slot: 'head' },
  };
  const SLOTS = { head: 'Head', face: 'Face', neck: 'Neck' };

  // Colour themes. Each has a pastel look for light mode and a neon look for dark mode.
  // All free to pick.
  const THEMES = {
    peach: { name: 'Peach milk', start: true, swatch: ['#ffb0c6', '#ff5fa2'] },
    mint: { name: 'Matcha mint', start: true, swatch: ['#9fe3c6', '#2dfcb0'] },
    sky: { name: 'Sky blue', start: true, swatch: ['#a9cdff', '#3ddcff'] },
    lavender: { name: 'Lavender', start: true, swatch: ['#cbb9ff', '#b57bff'] },
    lemon: { name: 'Lemon soda', start: true, swatch: ['#ffe39a', '#ffe14d'] },
  };
  // Every 10 levels there's a surprise. Levels 10, 30 and 50 bring a mystery friend (one you don't have yet);
  // the others bring a mystery gift: a snack or an outfit.
  // How you feel on a day: pick up to two.
  const MOODS = { happy: 'Happy', excited: 'Excited', loved: 'Loved', calm: 'Calm', tired: 'Tired', sad: 'Sad', stressed: 'Stressed', grumpy: 'Grumpy' };
  const MAX_MOODS = 2;

  /**
   * How a study session splits into focus rounds: { rounds, study, rest } in minutes.
   * f is the focus settings { work, short, long, longEvery }. No break after the last round.
   */
  function focusPlan(total, f) {
    let t = 0, rounds = 0, study = 0, rest = 0;
    while (t + f.work <= total) {
      t += f.work;
      study += f.work;
      rounds++;
      const brk = rounds % f.longEvery === 0 ? f.long : f.short;
      if (t + brk + f.work > total) break;
      t += brk;
      rest += brk;
    }
    return { rounds, study, rest };
  }

  // Seats for the yard. The garden bench is there from the start; the rest are prizes.
  // lift: how high your companion sits on it.
  const SEATS = {
    bench: { name: 'Garden bench', short: 'bench', lift: 6, start: true },
    log: { name: 'Log seat', short: 'log', lift: 8 },
    stool: { name: 'Mushroom stool', short: 'stool', lift: 11 },
    armchair: { name: 'Comfy armchair', short: 'armchair', lift: 8 },
    flowerbench: { name: 'Flower bench', short: 'bench', lift: 7 },
    cloud: { name: 'Cloud sofa', short: 'sofa', lift: 7 },
  };

  // Toys for the yard and the desktop. The ball is yours from the start; the rest are prizes.
  // play: 'fetch' (they carry it back and toss it to you), 'bat' (they pounce and swat it about first)
  // or 'wand' (you wave it and they jump for the feather).
  const TOYS = {
    ball: { name: 'Ball', play: 'fetch', start: true, tip: 'Drag it and let go. They bring it back!' },
    duck: { name: 'Squeaky duck', play: 'fetch', squeak: true, tip: 'Squeak! Throw it and they fetch it.' },
    frisbee: { name: 'Flying disc', play: 'fetch', glide: true, tip: 'Throw it high. They leap to catch it!' },
    yarn: { name: 'Yarn ball', play: 'bat', tip: 'Roll it along. They pounce and swat it.' },
    feather: { name: 'Feather wand', play: 'wand', tip: 'Wave it and they jump for the feather. Let go next to them and they hold it!' },
  };

  const MYSTERY_EVERY = 10;
  /** The surprise at a level: 'friend', 'gift' or null. */
  function mysteryAt(level, petsLeft) {
    if (!level || level % MYSTERY_EVERY) return null;
    return (level / MYSTERY_EVERY) % 2 === 1 && petsLeft > 0 ? 'friend' : 'gift';
  }
  /** How many mystery friends you've earned by a level (10 → 1, 30 → 2, ...). */
  function friendsBy(level) {
    return Math.min(PET_ORDER.length - START_PETS, Math.floor((Math.floor(level / MYSTERY_EVERY) + 1) / 2));
  }
  /** The next n surprises after a level, as [{ level, kind }]. */
  function nextSurprises(level, petsLeft, n) {
    const out = [];
    let left = petsLeft;
    for (let l = (Math.floor(level / MYSTERY_EVERY) + 1) * MYSTERY_EVERY; out.length < n; l += MYSTERY_EVERY) {
      const kind = mysteryAt(l, left);
      out.push({ level: l, kind });
      if (kind === 'friend') left--;
    }
    return out;
  }

  // Achievements: each one unlocks a reward.
  // They come in categories, and in series: goals that count the same thing (10, 25, 50 to-dos...).
  // The Trophy Shelf shows only the next goal in each series.
  const ACH_CATS = {
    todos: 'To-dos', top3: 'Top 3 and steps', deadlines: 'Deadlines', focus: 'Focus',
    habits: 'Habits and moods', planning: 'Planning', play: 'Play', growing: 'Growing up',
  };
  const stat = (key) => (s) => s.stats[key] || 0;
  const COUNTS = {
    todos: stat('todosDone'), quick: stat('quickAdds'), nightOwl: stat('nightOwl'), earlyBird: stat('earlyBird'),
    top3: stat('top3Days'), steps: stat('stepsDone'),
    deadlines: stat('deadlinesDone'), early: stat('deadlinesEarly'),
    focus: stat('focusSessions'), focusMin: stat('focusMinutes'),
    streak: stat('bestStreak'), checks: stat('habitChecks'), habits: (s) => (s.habits || []).length, moods: (s) => Object.keys(s.moods || {}).length,
    journal: (s) => Object.keys(s.journal || {}).length,
    water: stat('waterDays'),
    planned: (s) => (s.stats.plannedDates || []).length, repeats: stat('repeatEvents'), imports: stat('imports'), tags: (s) => (s.tags || []).length,
    pats: stat('pats'), feeds: stat('feeds'), bumps: stat('fistBumps'), balls: stat('balls'),
    footballWins: stat('footballWins'), goals: stat('goals'), saves: stat('saves'), blasterWins: stat('blasterWins'), glooms: stat('gloomsCheered'), memoryWins: stat('memoryWins'),
    level: (s) => levelFromXp(s.pet.xp), pets: (s) => (s.unlocked.pets || []).length,
  };
  /** One series: [id, name, desc, goal, reward, unit?] rows, easiest first. */
  const series = (cat, count, rows) => rows.map(([id, name, desc, goal, reward, unit]) =>
    Object.assign({ id, cat, series: count, name, desc, goal, value: COUNTS[count], reward }, unit ? { unit } : {}));
  const ACHIEVEMENTS = [
    ...series('todos', 'todos', [
      ['first_todo', 'Tiny step', 'Finish your first to-do', 1, ['treat', 'onigiri']],
      ['todo_10', 'Busy bee', 'Finish 10 to-dos', 10, ['seat', 'log']],
      ['todo_25', 'Task tamer', 'Finish 25 to-dos', 25, ['outfit', 'crown']],
      ['todo_50', 'Halfway hero', 'Finish 50 to-dos', 50, ['skin', 'rabbit/cocoa']],
      ['todo_100', 'Unstoppable', 'Finish 100 to-dos', 100, ['skin', 'cat/midnight']],
      ['todo_250', 'To-do legend', 'Finish 250 to-dos', 250, ['treats', 12]],
      ['todo_500', 'Five hundred club', 'Finish 500 to-dos', 500, ['treats', 15]],
      ['todo_1000', 'Thousand ticks', 'Finish 1,000 to-dos', 1000, ['treats', 25]],
    ]),
    ...series('todos', 'quick', [
      ['quick_10', 'Speedy', 'Quick-add 10 things', 10, ['outfit', 'sunglasses']],
      ['quick_50', 'Lightning fingers', 'Quick-add 50 things', 50, ['treats', 6]],
      ['quick_100', 'Quick draw', 'Quick-add 100 things', 100, ['treats', 8]],
      ['quick_250', 'Flash planner', 'Quick-add 250 things', 250, ['treats', 12]],
    ]),
    ...series('todos', 'nightOwl', [
      ['night_owl', 'Night owl', 'Finish a to-do after 11 PM', 1, ['outfit', 'beanie']],
      ['night_owl_10', 'Moonlight worker', 'Finish 10 to-dos after 11 PM', 10, ['treats', 5]],
      ['night_owl_25', 'Midnight scholar', 'Finish 25 to-dos after 11 PM', 25, ['treats', 8]],
    ]),
    ...series('todos', 'earlyBird', [
      ['early_bird', 'Early bird', 'Finish a to-do before 8 AM', 1, ['outfit', 'flowerclip']],
      ['early_bird_10', 'Sunrise starter', 'Finish 10 to-dos before 8 AM', 10, ['treats', 5]],
      ['early_bird_25', 'Morning person', 'Finish 25 to-dos before 8 AM', 25, ['treats', 8]],
    ]),
    ...series('top3', 'top3', [
      ['top3_1', 'Top of the list', 'Finish your top 3 for the first time', 1, ['treat', 'taiyaki']],
      ['top3_5', 'Big three', 'Finish your top 3 on 5 days', 5, ['treats', 5]],
      ['top3_20', 'Priority pro', 'Finish your top 3 on 20 days', 20, ['treat', 'macaron']],
      ['top3_50', 'Clear head', 'Finish your top 3 on 50 days', 50, ['treats', 12]],
      ['top3_100', 'Priority master', 'Finish your top 3 on 100 days', 100, ['treats', 20]],
      ['top3_365', 'Year of priorities', 'Finish your top 3 on 365 days', 365, ['treats', 30]],
    ]),
    ...series('top3', 'steps', [
      ['steps_5', 'Little by little', 'Tick off 5 steps', 5, ['treat', 'pudding']],
      ['steps_20', 'Step by step', 'Tick off 20 steps', 20, ['treats', 4]],
      ['steps_100', 'Mountain mover', 'Tick off 100 steps', 100, ['treats', 10]],
      ['steps_250', 'Trailblazer', 'Tick off 250 steps', 250, ['treats', 15]],
      ['steps_500', 'Summit', 'Tick off 500 steps', 500, ['treats', 20]],
    ]),
    ...series('deadlines', 'deadlines', [
      ['first_deadline', 'Deadline defeated', 'Finish a deadline', 1, ['treat', 'cupcake']],
      ['deadlines_10', 'Deadline slayer', 'Finish 10 deadlines', 10, ['skin', 'penguin/emperor']],
      ['deadlines_25', 'Deadline legend', 'Finish 25 deadlines', 25, ['treats', 10]],
      ['deadlines_50', 'Deadline master', 'Finish 50 deadlines', 50, ['treats', 15]],
      ['deadlines_100', 'Deadline champion', 'Finish 100 deadlines', 100, ['treats', 20]],
    ]),
    ...series('deadlines', 'early', [
      ['deadline_early', 'Ahead of schedule', 'Finish a deadline a day or more early', 1, ['outfit', 'roundglasses']],
      ['early_5', 'Way ahead', 'Finish 5 deadlines a day or more early', 5, ['treat', 'donut']],
      ['early_10', 'Well ahead', 'Finish 10 deadlines a day or more early', 10, ['treats', 8]],
      ['early_25', 'Time traveller', 'Finish 25 deadlines a day or more early', 25, ['treats', 12]],
    ]),
    ...series('focus', 'focus', [
      ['first_focus', 'Deep breath', 'Finish a focus session', 1, ['outfit', 'headphones']],
      ['focus_10', 'In the zone', 'Finish 10 focus sessions', 10, ['treat', 'boba']],
      ['focus_25', 'Calm and steady', 'Finish 25 focus sessions', 25, ['skin', 'turtle/ocean']],
      ['focus_50', 'Cosy corner', 'Finish 50 focus sessions', 50, ['seat', 'cloud']],
      ['focus_100', 'Focus master', 'Finish 100 focus sessions', 100, ['treats', 12]],
      ['focus_250', 'Zen master', 'Finish 250 focus sessions', 250, ['treats', 20]],
      ['focus_500', 'Focus legend', 'Finish 500 focus sessions', 500, ['treats', 30]],
    ]),
    ...series('focus', 'focusMin', [
      ['focus_10h', 'Marathon mind', 'Focus for 10 hours in total', 600, ['outfit', 'gradcap'], 'min'],
      ['focus_25h', 'Deep diver', 'Focus for 25 hours in total', 1500, ['treats', 8], 'min'],
      ['focus_50h', 'Flow state', 'Focus for 50 hours in total', 3000, ['treats', 15], 'min'],
      ['focus_100h', 'Hundred hours', 'Focus for 100 hours in total', 6000, ['treats', 20], 'min'],
      ['focus_250h', 'Lifelong learner', 'Focus for 250 hours in total', 15000, ['treats', 30], 'min'],
    ]),
    ...series('habits', 'streak', [
      ['streak_3', 'On a roll', 'Keep a habit going 3 days in a row', 3, ['treat', 'dango']],
      ['streak_7', 'Habit hero', 'Keep a habit going 7 days in a row', 7, ['outfit', 'flowercrown']],
      ['streak_14', 'Two-week wonder', 'Keep a habit going 14 days in a row', 14, ['skin', 'rabbit/snow']],
      ['streak_21', 'Garden keeper', 'Keep a habit going 21 days in a row', 21, ['seat', 'flowerbench']],
      ['streak_30', 'Rock solid', 'Keep a habit going 30 days in a row', 30, ['skin', 'turtle/galaxy']],
      ['streak_60', 'Evergreen', 'Keep a habit going 60 days in a row', 60, ['treats', 15]],
      ['streak_100', 'Hundred days', 'Keep a habit going 100 days in a row', 100, ['treats', 25]],
      ['streak_180', 'Half a year', 'Keep a habit going 180 days in a row', 180, ['treats', 30]],
      ['streak_365', 'Full circle', 'Keep a habit going 365 days in a row', 365, ['treats', 50]],
    ]),
    ...series('habits', 'checks', [
      ['checks_50', 'Watering can', 'Tick off habits 50 times', 50, ['treats', 6]],
      ['checks_200', 'Green thumb', 'Tick off habits 200 times', 200, ['treats', 12]],
      ['checks_500', 'Master gardener', 'Tick off habits 500 times', 500, ['treats', 18]],
      ['checks_1000', 'In full bloom', 'Tick off habits 1,000 times', 1000, ['treats', 25]],
    ]),
    ...series('habits', 'habits', [
      ['habits_3', 'Little garden', 'Grow 3 habits at once', 3, ['treats', 4]],
      ['habits_5', 'Busy garden', 'Grow 5 habits at once', 5, ['treats', 6]],
      ['habits_8', 'Big garden', 'Grow 8 habits at once', 8, ['treats', 8]],
    ]),
    ...series('habits', 'moods', [
      ['moods_7', 'Feelings check', 'Note how you feel on 7 days', 7, ['treats', 4]],
      ['moods_30', 'Know yourself', 'Note how you feel on 30 days', 30, ['treats', 8]],
      ['moods_100', 'Feelings journal', 'Note how you feel on 100 days', 100, ['treats', 12]],
      ['moods_365', 'A year of feelings', 'Note how you feel on 365 days', 365, ['treats', 25]],
    ]),
    ...series('habits', 'journal', [
      ['journal_1', 'Dear diary', 'Write a note about your day', 1, ['treats', 3]],
      ['journal_7', 'Little stories', 'Write notes on 7 days', 7, ['treats', 5]],
      ['journal_30', 'Memory keeper', 'Write notes on 30 days', 30, ['treats', 10]],
      ['journal_100', 'Life story', 'Write notes on 100 days', 100, ['treats', 20]],
    ]),
    ...series('habits', 'water', [
      ['water_1', 'Hydrated', 'Reach your water goal for the day', 1, ['treats', 3]],
      ['water_7', 'Well watered', 'Reach your water goal on 7 days', 7, ['treats', 5]],
      ['water_30', 'Fresh as a daisy', 'Reach your water goal on 30 days', 30, ['treats', 10]],
      ['water_100', 'Water wizard', 'Reach your water goal on 100 days', 100, ['treats', 20]],
    ]),
    ...series('planning', 'planned', [
      ['planner_7', 'Master planner', 'Plan events on 7 different days', 7, ['skin', 'dog/dalmatian']],
      ['planner_30', 'Big planner', 'Plan events on 30 different days', 30, ['treats', 8]],
      ['planner_100', 'Planning pro', 'Plan events on 100 different days', 100, ['treats', 12]],
      ['planner_365', 'Year planner', 'Plan events on 365 different days', 365, ['treats', 25]],
    ]),
    ...series('planning', 'repeats', [
      ['repeat_1', 'Creature of habit', 'Set up a repeating event', 1, ['outfit', 'bowtie']],
      ['repeat_5', 'Like clockwork', 'Set up 5 repeating events', 5, ['treats', 5]],
      ['repeat_10', 'Routine builder', 'Set up 10 repeating events', 10, ['treats', 8]],
    ]),
    ...series('planning', 'imports', [
      ['import_1', 'All synced up', 'Connect or import a calendar', 1, ['outfit', 'tie']],
      ['import_3', 'Calendar collector', 'Connect or import calendars 3 times', 3, ['treats', 5]],
    ]),
    ...series('planning', 'tags', [
      ['tags_3', 'Neatly sorted', 'Make 3 subjects or projects', 3, ['treat', 'icecream']],
      ['tags_6', 'Colour coded', 'Make 6 subjects or projects', 6, ['treats', 4]],
      ['tags_10', 'Everything in its place', 'Make 10 subjects or projects', 10, ['treats', 6]],
    ]),
    ...series('play', 'pats', [
      ['pats_50', 'Best buds', 'Pat your companion 50 times', 50, ['outfit', 'scarf']],
      ['pats_200', 'Snuggle squad', 'Pat your companion 200 times', 200, ['skin', 'cat/ginger']],
      ['pats_500', 'Cuddle champion', 'Pat your companion 500 times', 500, ['treats', 10]],
      ['pats_1000', 'Pat master', 'Pat your companion 1,000 times', 1000, ['treats', 15]],
      ['pats_2500', 'Endless cuddles', 'Pat your companion 2,500 times', 2500, ['treats', 25]],
    ]),
    ...series('play', 'feeds', [
      ['feed_10', 'Snack time', 'Feed 10 treats', 10, ['treat', 'cake']],
      ['feed_25', 'Picnic time', 'Feed 25 treats', 25, ['seat', 'stool']],
      ['feed_50', 'Little chef', 'Feed 50 treats', 50, ['treats', 8]],
      ['feed_100', 'Feast mode', 'Feed 100 treats', 100, ['treats', 12]],
      ['feed_250', 'Gourmet', 'Feed 250 treats', 250, ['treats', 18]],
      ['feed_500', 'Food critic', 'Feed 500 treats', 500, ['treats', 25]],
    ]),
    ...series('play', 'bumps', [
      ['bumps_10', 'Bump buddies', 'Fist bump 10 times', 10, ['outfit', 'bandana']],
      ['bumps_50', 'Bump crew', 'Fist bump 50 times', 50, ['treats', 6]],
      ['bumps_100', 'Bump legend', 'Fist bump 100 times', 100, ['treats', 8]],
      ['bumps_250', 'Power bump', 'Fist bump 250 times', 250, ['treats', 12]],
    ]),
    ...series('play', 'balls', [
      ['balls_10', 'Fetch champ', 'Play ball 10 times', 10, ['outfit', 'cap']],
      ['balls_50', 'Ball buddy', 'Play ball 50 times', 50, ['treats', 6]],
      ['balls_100', 'Fetch fanatic', 'Play ball 100 times', 100, ['treats', 8]],
      ['balls_250', 'Golden arm', 'Play ball 250 times', 250, ['treats', 12]],
    ]),
    ...series('play', 'footballWins', [
      ['football_win', 'Penalty pro', 'Win a penalty shootout', 1, ['treat', 'orange']],
      ['football_5', 'Shootout star', 'Win 5 penalty shootouts', 5, ['skin', 'dog/husky']],
      ['football_10', 'Cup winner', 'Win 10 penalty shootouts', 10, ['treats', 10]],
      ['football_25', 'Hall of fame', 'Win 25 penalty shootouts', 25, ['treats', 18]],
    ]),
    ...series('play', 'goals', [
      ['goals_25', 'Golden boot', 'Score 25 penalty goals', 25, ['outfit', 'sweatband']],
      ['goals_100', 'Top scorer', 'Score 100 penalty goals', 100, ['treats', 10]],
      ['goals_250', 'Net buster', 'Score 250 penalty goals', 250, ['treats', 15]],
      ['goals_500', 'Goal machine', 'Score 500 penalty goals', 500, ['treats', 22]],
    ]),
    ...series('play', 'saves', [
      ['saves_25', 'Safe hands', 'Make 25 penalty saves', 25, ['treats', 6]],
      ['saves_100', 'Brick wall', 'Make 100 penalty saves', 100, ['treats', 10]],
      ['saves_250', 'Golden gloves', 'Make 250 penalty saves', 250, ['treats', 15]],
    ]),
    ...series('play', 'blasterWins', [
      ['blaster_win', 'Sunshine squad', 'Clear all 5 waves in Snack Blaster', 1, ['treats', 6]],
      ['blaster_5', 'Sunshine hero', 'Clear all 5 waves in Snack Blaster 5 times', 5, ['treats', 10]],
      ['blaster_10', 'Sunshine legend', 'Clear all 5 waves in Snack Blaster 10 times', 10, ['treats', 15]],
      ['blaster_25', 'Rain stopper', 'Clear all 5 waves in Snack Blaster 25 times', 25, ['treats', 22]],
    ]),
    ...series('play', 'memoryWins', [
      ['memory_win', 'Sharp memory', 'Win a game of Snack pairs', 1, ['treats', 4]],
      ['memory_5', 'Memory whiz', 'Win 5 games of Snack pairs', 5, ['treats', 8]],
      ['memory_10', 'Never forgets', 'Win 10 games of Snack pairs', 10, ['treats', 12]],
      ['memory_25', 'Memory champion', 'Win 25 games of Snack pairs', 25, ['treats', 20]],
    ]),
    ...series('play', 'glooms', [
      ['glooms_100', 'Cheer squad', 'Cheer up 100 gloomies in Snack Blaster', 100, ['treats', 6]],
      ['glooms_500', 'Cloud buster', 'Cheer up 500 gloomies in Snack Blaster', 500, ['treats', 10]],
      ['glooms_1000', 'Sunny skies', 'Cheer up 1,000 gloomies in Snack Blaster', 1000, ['treats', 18]],
    ]),
    ...series('growing', 'level', [
      ['level_5', 'Growing up', 'Reach level 5', 5, ['outfit', 'partyhat']],
      ['level_10', 'Legendary buddy', 'Reach level 10', 10, ['outfit', 'wizardhat']],
      ['level_15', 'Home sweet home', 'Reach level 15', 15, ['seat', 'armchair']],
      ['level_20', 'Old friends', 'Reach level 20', 20, ['treats', 10]],
      ['level_30', 'Best of friends', 'Reach level 30', 30, ['treats', 15]],
      ['level_50', 'Friends forever', 'Reach level 50', 50, ['treats', 25]],
      ['level_75', 'Legends together', 'Reach level 75', 75, ['treats', 35]],
      ['level_99', 'Top of the world', 'Reach level 99, the highest level', 99, ['treats', 50]],
    ]),
    ...series('growing', 'pets', [['all_pets', 'Animal friend', 'Meet all five companions', 5, ['skin', 'penguin/gold']]]),
  ];

  function rewardName(reward) {
    const [kind, id] = reward;
    if (kind === 'treat') return (TREATS[id] || {}).name || id;
    if (kind === 'outfit') return (OUTFITS[id] || {}).name || id;
    if (kind === 'seat') return (SEATS[id] || {}).name || id;
    if (kind === 'toy') return (TOYS[id] || {}).name || id;
    if (kind === 'theme') return ((THEMES[id] || {}).name || id) + ' theme';
    if (kind === 'treats') return `a basket of ${id} snacks`;
    if (kind === 'snack') return `${(TREATS[id] || {}).name || id} ×${reward[2]}`;
    if (kind === 'skin') { const [pet] = String(id).split('/'); return `${SKINS[id] || id} ${PETS[pet] ? PETS[pet].label.toLowerCase() + ' ' : ''}skin`; }
    return id;
  }
  function unlockedBy(kind, id) {
    return ACHIEVEMENTS.find((a) => a.reward[0] === kind && a.reward[1] === id) || null;
  }

  // ---------- levels ----------
  const xpForLevel = (level) => 20 * (level - 1) * level; // 1:0, 2:40, 3:120, 5:400, 10:1800
  function levelFromXp(xp) {
    let l = 1;
    while (xp >= xpForLevel(l + 1) && l < 99) l++;
    return l;
  }
  function levelProgress(xp) {
    const level = levelFromXp(xp);
    const from = xpForLevel(level);
    const to = xpForLevel(level + 1);
    return { level, into: xp - from, need: to - from, pct: Math.round(((xp - from) / (to - from)) * 100) };
  }

  // Happiness drifts down slowly when you're away, but never below 30.
  function happiness(pet, nowMs) {
    const hours = Math.max(0, (nowMs - (pet.lastInteraction || nowMs)) / 3600000);
    return Math.max(30, Math.min(100, Math.round((pet.happiness == null ? 80 : pet.happiness) - hours * 1.5)));
  }

  // ---------- habits ----------
  function habitScheduled(h, key) {
    return !Array.isArray(h.days) || h.days.length === 0 || h.days.includes(Plan.weekday(key));
  }
  function habitStreak(h, today) {
    const log = h.log || {};
    let key = today;
    if (habitScheduled(h, key) && !log[key]) key = Plan.addDays(key, -1);
    const start = h.created || '2000-01-01';
    let n = 0;
    for (let i = 0; i < 1000 && key >= start; i++) {
      if (habitScheduled(h, key)) {
        if (log[key]) n++;
        else break;
      }
      key = Plan.addDays(key, -1);
    }
    return n;
  }

  // ---------- what the companion says ----------
  // A line with {name} in it uses what your companion calls you (Settings > You). Those lines are
  // only picked once you've set a name, so "So proud of you!" and "So proud of you, May!" both turn up.
  const LINES = {
    pat: ['Hehe, that tickles!', 'More pats please!', 'You\'re the best!', '*happy wiggle*', 'I like you lots!', 'Purr-fect.', 'Yay, pats!', 'Mmm, right there!', '*melts happily*', 'Okay, one more. Or ten.', 'Pat pat! Hehe.', 'You\'re the best, {name}!', 'I like you lots, {name}!', '{name}, your pats are the best!'],
    boop: ['Boop!', 'Hey, my nose!', 'Beep boop!', 'Hehe, boop back!', '*tiny sneeze* Hehe!', 'Boop received!', 'Nose boop! A classic.', 'Boop right back at you, {name}!', 'Hey! {name} booped me!'],
    poke: ['Hehe, that tickles!', 'Hey! Hehe.', '*giggle*', 'Who, me?', 'Hi hi!', 'Yes? Hehe.', 'Hehe, hi {name}!', 'You rang, {name}?'],
    paw: ['Paw shake!', 'High five!', 'Hi! *waves*', 'That\'s my paw! Hehe.', 'Hold paws?', 'Paw-some!', 'High five, {name}!', 'Hello, {name}! *waves*'],
    bumpAsk: ['Fist bump?', 'Up top!', 'Bump it!', 'Paw bump?', 'Give me one!', 'Bump, {name}?', '{name}! Up top!'],
    bumpYes: ['Yeah! Team work!', 'Bump! We got this!', 'Pow! Nice one!', 'Boom! Best team!', 'Yesss!', 'We make a great team, {name}!', 'Pow! Nice one, {name}!'],
    bumpMiss: ['Aw, next time!', 'Left hanging...', 'It\'s okay, I\'ll wait.', 'Maybe later, then!', 'Next time, {name}!'],
    ballAsk: ['Throw the ball! Click it!'],
    ballYes: ['Got it!', 'Again! Again!', 'Nice throw!', 'Fetch champion!', 'Wheee!', 'Great throw, {name}!'],
    morning: ['Good morning!', 'Rise and shine!', 'Morning, sunshine!', 'Morning!', 'Top of the morning!'],
    afternoon: ['Good afternoon!', 'Hey there!', 'Hi there!', 'Hello!'],
    evening: ['Good evening!', 'Hi again!', 'Evening!'],
    todo: ['Nice work!', 'One down!', 'You did it!', 'Ticked off!', 'Done and dusted!', 'Look at you go!', 'Another one done!', 'Yay, progress!', 'Nice work, {name}!', 'So proud of you, {name}!', '{name}, you did it!'],
    focusDone: ['Great focus! Break time.', 'Wow, you were in the zone!', 'That was some serious focus!', 'Session done! Stretch time.', 'Great focus, {name}! Break time.', '{name}, you were in the zone!'],
    breakDone: ['Break\'s over! Another round?', 'Feeling fresh? Let\'s go again!', 'Ready for another round?', 'Recharged? Let\'s do this!', 'Ready when you are, {name}!'],
    waterLog: ['Glug glug!', 'Refreshing!', 'Ahh, nice and cool.', 'Good sip!', 'Splish splash!', 'Every sip counts!'],
    waterGoal: ['Water goal reached! You\'re all topped up.', 'Bottle full! Great job, {name}!', 'You drank all your water today!', 'Hydration hero!'],
    water: ['Sip some water?', 'Hydration check!', 'Time for a drink of water.', 'Water break! Glug glug.', 'Sip some water, {name}?'],
    stretch: ['Let\'s stretch! Arms up!', 'Roll those shoulders.', 'Stand up and wiggle a bit!', 'Reach for the sky!', '{name}, stretch time!'],
    eyes: ['Look at something far away for 20 seconds.', 'Rest your eyes for a moment.', 'Blink blink! Give your eyes a rest.', 'Rest your eyes for a bit, {name}.'],
    posture: ['Posture check! Sit up tall, shoulders back.', 'Feet flat, back straight. Like me!', 'Unscrunch your shoulders. Ahh, better.', 'Sit up straight! I\'m doing it too.', 'Sit up tall, {name}!'],
    walk: ['Let\'s go for a little walk!', 'Time to stretch your legs. A quick walk?', 'A short walk does wonders. Wanna go?', 'Get some fresh air for a few minutes!', 'Fancy a little walk, {name}?'],
    cheer: ['I\'m so proud of you!', 'So proud of you!', 'You\'re doing better than you think.', 'Every small step counts.', 'You\'ve got this. I believe in you!', 'Be kind to yourself today.', 'Look how far you\'ve come!', 'You\'re allowed to rest too.', 'You make my day brighter!', 'Progress, not perfection.', 'Whatever happens today, I\'m on your side.', 'I\'m cheering for you!', 'It\'s okay to go slow.', 'You\'re stronger than you know.',
      'So proud of you, {name}!', '{name}, you\'ve got this!', 'You make my day brighter, {name}!', 'I believe in you, {name}.', '{name}, look how far you\'ve come!', 'I\'m on your side, {name}. Always.'],
    focusCheer: ['You\'ve got this!', 'Keep going, you\'re doing great!', 'Focus mode: on! I\'m right here.', 'One step at a time.', 'Look at you go!', 'So proud of you!', 'Almost there, keep it up!', 'Deep breath. You can do it.', 'Nice and steady.', 'Little by little.',
      'Keep going, {name}!', 'You\'ve got this, {name}!', 'So proud of you, {name}!', '{name}, you\'re doing great!'],
    mood_happy: ['Yay! Happy you, happy me!', 'Your smile is catching!', 'Love to see you smiling, {name}!'],
    mood_excited: ['Ooh, what\'s the exciting news?', 'Woohoo! Let\'s go!', 'Tell me everything, {name}!'],
    mood_loved: ['Aww, I love you too!', 'Sending hugs right back!', 'Love you too, {name}!'],
    mood_calm: ['Calm and cosy. Nice.', 'Ahh, peaceful vibes.', 'Nice and peaceful, {name}.'],
    mood_tired: ['Rest when you can. I\'ll keep watch.', 'Maybe a nap later? You deserve it.', 'Go easy on yourself today, {name}.'],
    mood_sad: ['Sending you the biggest hug.', 'It\'s okay to have sad days. I\'m here.', 'I\'m right here, {name}.'],
    mood_stressed: ['Deep breath in... and out. One thing at a time.', 'You don\'t have to do it all at once.', 'One thing at a time, {name}. You can do this.'],
    mood_grumpy: ['Grumpy days happen. Snack break?', 'Want a pat? It helps. Trust me.', 'Aww, {name}. Snack break?'],
    focusHalf: ['Halfway there! You\'re doing amazing.', 'Half done already! Keep that energy!', 'Halfway! I\'m so proud of you.', 'Halfway, {name}! Keep going!'],
    focusEnd: ['Last 5 minutes! Finish strong!', 'Almost break time. You\'ve got this!', 'Nearly there, keep going!', 'Nearly done, {name}! Finish strong!'],
    breakCheer: ['Break time! Stretch with me!', 'Wiggle your fingers!', 'Grab some water!', 'Look away from the screen for a bit.', 'Ahh, rest is nice.', 'Shake out your shoulders!', 'Rest up, {name}!'],
    missed: ['I missed you!', 'You\'re back! Yay!', 'There you are!', 'I missed you, {name}!', '{name}! You\'re back!'],
    idle: ['What are we doing today?', 'I believe in you!', 'Is it snack time yet?', 'You\'ve got this!', 'One thing at a time.', 'Let\'s make today cosy.', 'Don\'t forget to drink water!', 'What shall we do, {name}?'],
    clear: ['Nothing planned. A free day!', 'Your day is wide open.', 'No plans yet. Shall we make some?'],
    fed: ['Yum, thank you!', 'Nom nom nom!', 'Tasty!', 'Mmm, delicious!', 'Thank you, {name}!', 'Yum! You spoil me, {name}.'],
    favorite: ['My favourite! I love you!', 'Best. Snack. Ever!', 'My favourite! Thank you, {name}!', 'You remembered my favourite, {name}!'],
    footballWin: ['Good game! You\'re a star striker!', 'You won! Rematch?', 'What a match! GG!', 'Good game, {name}! You\'re a star!'],
    blasterWin: ['We did it! The yard is all sunshine!', 'Team work! Every gloomy is smiling now!', 'Snack heroes! High five!', 'Snack heroes, {name}! High five!'],
    blasterLose: ['Phew, so many gloomies! Again?', 'Good try! We cheered up loads of them!', "They got grumpy-sneaky! Let's try again!", 'Good try, {name}! Again?'],
    footballLose: ['I won! Hehe, rematch?', 'Good game! You almost had me!', 'GG! Practice makes perfect!', 'Good game, {name}! Rematch?'],
    memoryWin: ['You cleared your board first! Great memory!', 'So quick! You win!', 'You win! Your memory is amazing!', 'Great memory, {name}!'],
    memoryLose: ['I finished first! Hehe, again?', 'Good race! My memory was extra good today!', 'So close! Rematch?', 'Good race, {name}! Again?'],
    memoryTeamWin: ['We did it together! Great teamwork!', 'High paw, {name}! What a team!', 'Board cleared! We make a great team!'],
    memoryTeamLose: ["Time's up! So close. Again?", 'Almost, {name}! One more try?', "Out of time! We'll get it next time!"],
    memoryDraw: ['A draw! We remembered the same!', 'Even-steven! One more?', 'A draw, {name}! Great minds!'],
    footballDraw: ['A draw! We\'re both champions!', 'So close! Again?', 'A draw, {name}! We\'re both champions!'],
    // Meal check-ins: asked once around each meal time.
    breakfast: ['Good morning! Have you had breakfast yet?', 'Breakfast time! Did you eat something?', 'Morning! Did you have breakfast?', 'Have you had breakfast yet, {name}?'],
    lunch: ['Lunch time! Have you eaten yet?', 'Did you have lunch?', 'Tummy check! Have you had lunch?', 'Have you had lunch yet, {name}?'],
    tea: ['Tea time! Have you had a snack?', 'Snack break? Did you have a little something?', 'It\'s tea time! Had a snack yet?', 'Tea time, {name}! Had a snack?'],
    dinner: ['Dinner time! Have you eaten yet?', 'Did you have dinner?', 'It\'s getting late. Have you had dinner?', 'Have you had dinner yet, {name}?'],
    ate: ['Yay! A happy tummy is a happy you.', 'Good! Thanks for looking after yourself.', 'Yum! I\'m glad you ate.', 'Proud of you, {name}!'],
    snacked: ['Yum! Snacks make everything better.', 'Nice! A little treat keeps you going.', 'Good! Snack buddies!', 'Yum, {name}! Good choice.'],
    recapBusy: ['What a week! You got so much done.', 'Wow, look at all of that! I\'m so proud of you.', 'A big week! Remember to rest too.', 'What a week, {name}! So proud of you.'],
    recapGood: ['A good week! Little steps add up.', 'Nice work this week. Let\'s keep going!', 'Steady and lovely. Well done!', 'Good week, {name}! Let\'s keep going.'],
    recapQuiet: ['A quiet week. Rest matters too!', 'A slow week is okay. I\'m here for the next one.', 'Some weeks are for resting. That\'s fine!', 'A quiet week, {name}. That\'s okay!'],
    notYet: ['Okay! Try to eat something soon. I\'ll check again in a bit.', 'Don\'t forget, okay? I\'ll ask again soon.', 'Your tummy needs fuel! I\'ll check in a little while.', 'Please eat soon, {name}. I\'ll check again.'],
  };
  /** A random item. For lines, pass what your companion calls you: {name} lines need one, and are skipped without it. */
  function pick(list, name) {
    const pool = name ? list : list.filter((l) => typeof l !== 'string' || !l.includes('{name}'));
    const from = pool.length ? pool : list;
    const item = from[Math.floor(Math.random() * from.length)];
    return typeof item === 'string' ? item.replace(/\{name\}/g, name || 'friend') : item;
  }

  // ---------- special days ----------
  const FIXED_DAYS = {
    '01-01': ['newyear', 'Happy New Year'],
    '02-14': ['valentine', "Happy Valentine's Day"],
    '10-31': ['halloween', 'Happy Halloween'],
    '12-24': ['xmaseve', 'Merry Christmas Eve'],
    '12-25': ['xmas', 'Merry Christmas'],
    '12-31': ['nye', "Happy New Year's Eve"],
  };
  const LUNAR_NEW_YEAR = ['2026-02-17', '2027-02-06', '2028-01-26', '2029-02-13', '2030-02-03', '2031-01-23', '2032-02-11', '2033-01-31'];
  function easter(year) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  /**
   * A birthday or holiday on this day (YYYY-MM-DD), or null.
   * birthday is 'MM-DD'. Returns { id, wish } where wish is like "Happy Halloween".
   */
  function specialDay(key, birthday) {
    const md = String(key).slice(5);
    if (birthday && birthday === md) return { id: 'birthday', wish: 'Happy birthday' };
    if (FIXED_DAYS[md]) return { id: FIXED_DAYS[md][0], wish: FIXED_DAYS[md][1] };
    if (LUNAR_NEW_YEAR.includes(key)) return { id: 'lunar', wish: 'Happy Lunar New Year' };
    if (easter(Number(key.slice(0, 4))) === key) return { id: 'easter', wish: 'Happy Easter' };
    return null;
  }
  /** "Happy Halloween, May!" or "Good morning, May!" */
  function greeting(date, name, birthday, word) {
    const sp = specialDay(Plan.dateKey(date), birthday);
    const base = sp ? sp.wish : (word || greetingWord(date.getHours())).replace(/[!.]+$/, '');
    return `${base}${name ? ', ' + name : ''}!`;
  }
  function greetingWord(hour) {
    if (hour < 12) return pick(LINES.morning);
    if (hour < 18) return pick(LINES.afternoon);
    return pick(LINES.evening);
  }

  return {
    PETS, PET_ORDER, PET_DESIGNS, START_PETS, FREE_SKINS, SKINS, skinFree, TREATS, OUTFITS, SEATS, TOYS, SLOTS, THEMES, ACHIEVEMENTS, ACH_CATS, LINES, MYSTERY_EVERY,
    MOODS, MAX_MOODS, focusPlan, rewardName, unlockedBy, mysteryAt, friendsBy, nextSurprises, xpForLevel, levelFromXp, levelProgress, happiness,
    habitScheduled, habitStreak, pick, greetingWord, specialDay, greeting, easter,
  };
});
