import type { CompartmentSlug, ItemType } from "@/lib/compartments";
import { asUser } from "@/lib/db";
import { createItemWith, TABLES } from "@/lib/items";
import type { ItemInput } from "@/lib/types";

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const ahead = (days: number) => new Date(Date.now() + days * DAY).toISOString();
/** A day in the previous calendar month, so "last month" questions have an answer. */
function lastMonth(day: number) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() - 1, day, 15, 30).toISOString();
}

type Seed = [CompartmentSlug, ItemType, string, string, Partial<ItemInput>?];

/**
 * Invented sample content about a fictional founder. It exists so the app can
 * be explored before real data goes in; every row is tagged source = 'sample'
 * and can be removed in one click.
 */
function samples(): Seed[] {
  return [
    // ── Memories
    ["memories", "memory", "Dinner with Aarav before his move to Lisbon", "Long dinner at the Georgian place on Exmouth Market. Aarav is leaving in March to run growth for a fintech in Lisbon. We agreed to do a yearly trip together so the friendship does not turn into a group chat.", { date: ago(24), category: "Conversations", tags: ["aarav", "friends"] }],
    ["memories", "memory", "Moved into the canal-side flat", "Got the keys on a Friday, slept on the floor the first night. First home that feels chosen rather than convenient. The light in the kitchen at 8am is the reason I took it.", { date: ago(250), category: "Life events" }],
    ["memories", "memory", "First talk at a founders' meetup", "Spoke for twelve minutes about what we got wrong in the first cafe pilot. Hands were shaking for the first two. Three people asked for the pricing sheet afterwards.", { date: ago(140), category: "Milestones", tags: ["speaking"] }],
    ["memories", "memory", "Nani's 80th birthday", "Forty-one relatives in one garden in Pune. She told the story about the train to Lahore again and everyone listened like it was the first time. I recorded twenty minutes of audio.", { date: ago(310), category: "Life events", tags: ["family"] }],
    ["memories", "memory", "Maya told me I am allowed to slow down", "Walk on the Heath. She said the company will not be saved by me answering Slack at midnight. I did not agree in the moment but I have thought about it every day since.", { date: ago(12), category: "Conversations", tags: ["maya"] }],

    // ── Work
    ["work", "note", "Notes on beverage manufacturing", "Co-packers want a minimum run of roughly 5,000 cases, so small batch testing has to happen on a pilot line or in a shared kitchen. Tunnel pasteurisation is gentler on tea flavour than hot fill but adds about 4p a can. Target carbonation is 3.2 volumes of CO2; above 3.5 the cans dome in summer warehouses. Aluminium cans beat glass on freight and breakage, glass wins on shelf presence in cafes. Lead time from purchase order to pallets is six weeks, and printed cans need a twelve-week forecast. Shelf life target is nine months ambient.", { category: "Operations", tags: ["beverage", "manufacturing", "co-packer"] }],
    ["work", "memory", "Call with Priya Nair about the seed round", "Forty minute call with Priya from Northlight Ventures. She is interested in leading a £1.2m seed but wants to see three more months of cafe retention data first. Her worry is customer acquisition cost outside London. She offered introductions to two angels from the drinks industry and asked for an updated deck and the cohort spreadsheet before her partner meeting.", { date: lastMonth(14), category: "Meetings", tags: ["investor", "fundraising", "priya"] }],
    ["work", "project", "Sparkling tea pilot in 20 cafes", "Place three flavours in twenty independent cafes for eight weeks. Measure reorder rate, sell-through per week and which flavour gets dropped first.", { status: "active", progress: 45, date: ahead(40), category: "Operations", tags: ["pilot"] }],
    ["work", "project", "Rebuild the investor data room", "One folder a partner can read in fifteen minutes: deck, cohort retention, unit economics, cap table, pilot contracts.", { status: "active", progress: 70, date: ahead(12), category: "Documents", tags: ["fundraising"] }],
    ["work", "note", "Operating review: the numbers that matter", "Gross margin 41% at current volumes, 58% once we move to the larger co-packer run. Reorder rate across pilot cafes is 72%. Cash runway is seven months at today's burn. The single biggest lever is freight: consolidating to one weekly pallet drop saves about £1,900 a month.", { category: "Operations", tags: ["finance", "metrics"] }],
    ["work", "memory", "Site visit to the Kent bottling plant", "Walked the line with Tom Becker. Their canning line runs 12,000 cans an hour and they can slot us in every second Thursday. They will not hold our packaging stock for more than thirty days.", { date: ago(62), category: "Companies", tags: ["supplier", "manufacturing"] }],
    ["work", "note", "Hiring plan: first operations hire", "Looking for someone who has run supply for a food or drink brand from one to ten pallets a week. Must be comfortable calling a haulier at 6am. Budget £48-55k plus options.", { category: "Jobs", tags: ["hiring"] }],

    // ── Goals
    ["goals", "goal", "Close the seed round", "Raise £1.2m with a lead who understands consumer goods. Term sheet signed, money in the bank.", { status: "active", progress: 60, date: ahead(60), category: "Short-term", meta: { horizon: "short" }, tags: ["fundraising"] }],
    ["goals", "goal", "Run a half marathon under 1:50", "Hackney Half in the spring. Current best is 1:57.", { status: "active", progress: 40, date: ahead(130), category: "Short-term", meta: { horizon: "short" }, tags: ["running"] }],
    ["goals", "goal", "Read 24 books this year", "Two a month, at least half of them not about business.", { status: "active", progress: 58, date: ahead(90), category: "Short-term", meta: { horizon: "short" }, tags: ["reading"] }],
    ["goals", "goal", "Hold a real conversation in Spanish", "Thirty minutes with a native speaker without switching to English.", { status: "active", progress: 25, date: ahead(400), category: "Long-term", meta: { horizon: "long" }, tags: ["spanish"] }],
    ["goals", "goal", "Build a company that employs fifty people", "Not headcount for its own sake: fifty people with good jobs making something that is on a shelf.", { status: "active", progress: 10, date: ahead(1500), category: "Long-term", meta: { horizon: "long" } }],
    ["goals", "goal", "See the northern lights", "Tromsø or Abisko, in winter, with enough days to wait out the cloud.", { status: "planned", progress: 0, category: "Bucket list", meta: { horizon: "long" }, tags: ["travel"] }],
    ["goals", "goal", "Ship the first production run", "First 5,000 cases off a real line with our name on them.", { status: "done", progress: 100, date: ago(95), category: "Achievements", meta: { horizon: "short" } }],

    // ── People
    ["people", "person", "Priya Nair", "Met through the Northlight open office hours. Direct, numbers first, replies within a day. Prefers a short monthly update over calls. Cares most about retention and freight costs.", { date: lastMonth(14), category: "Investors", meta: { relationship: "Investor", company: "Northlight Ventures", role: "Partner" }, tags: ["fundraising"] }],
    ["people", "person", "Daniel Okafor", "Founder I met at the climate tech meetup. Runs a recycling logistics company that collects glass and aluminium from restaurants. Offered to share his council contacts and is curious about a returnable can scheme.", { date: ago(18), category: "Founders", meta: { relationship: "Founder", company: "LoopCycle", role: "CEO" }, tags: ["recycling"] }],
    ["people", "person", "Maya Fernandes", "Closest friend since university. Doctor, works nights every third week. The person who tells me the truth. Loves cold-water swimming and hates surprise parties.", { date: ago(12), category: "Friends", meta: { relationship: "Friend" } }],
    ["people", "person", "Aarav Mehta", "Old flatmate. Moving to Lisbon to lead growth at a fintech. Annual trip agreed.", { date: ago(24), category: "Friends", meta: { relationship: "Friend", company: "Tagus Pay", role: "Head of Growth" } }],
    ["people", "person", "Sofia Marín", "Former COO of a soft drinks brand that sold to a major. Mentor, one call a month. Her rule: never sign a co-packer contract without a volume exit clause.", { date: ago(33), category: "Key relationships", meta: { relationship: "Mentor", role: "Advisor" }, tags: ["beverage"] }],
    ["people", "person", "Mum", "Birthday is 14 March. Orchids, not lilies. Calls on Sunday evenings and likes to hear about the food, not the company.", { date: ago(5), category: "Family", meta: { relationship: "Family" } }],
    ["people", "person", "Tom Becker", "Account manager at the Kent bottling plant. Honest about line availability. Reach him by phone, not email.", { date: ago(62), category: "Professional network", meta: { relationship: "Supplier", company: "Medway Canning", role: "Account Manager" } }],

    // ── Ideas
    ["ideas", "note", "Deposit-return recycling for apartment blocks", "Startup idea: smart recycling bins in the bin stores of apartment buildings. Residents scan a QR code when they drop off cans and bottles and get a few pence of credit against their service charge. Revenue comes from selling clean sorted material to recyclers and from councils who pay per tonne diverted from landfill. The hard part is contamination; the bin has to reject the wrong material.", { category: "Startup ideas", tags: ["recycling", "climate", "startup"] }],
    ["ideas", "note", "Refill kiosks for sparkling water in offices", "A tap, not a fridge. Offices pay a monthly fee, staff refill their own bottles, flavours come as concentrate pods. Removes the freight cost of shipping water.", { category: "Business opportunities", tags: ["beverage"] }],
    ["ideas", "note", "A sommelier for drinks without alcohol", "Product concept: an app that pairs non-alcoholic drinks with a restaurant's menu and prints a small pairing card. Restaurants want something to offer the table that is not just cola.", { category: "Product concepts", tags: ["beverage", "app"] }],
    ["ideas", "note", "Postcards from your future self", "Write a postcard today, it gets posted to you in a year. Creative side project, zero business model, would make people happy.", { category: "Creative ideas" }],
    ["ideas", "note", "Gyms should sell sleep", "Random thought: recovery is half of training and nobody sells it properly. Nap pods, blackout rooms, a sleep coach included in the membership.", { category: "Random thoughts", tags: ["health"] }],

    // ── Travel
    ["travel", "memory", "Long weekend in Lisbon", "Alfama at dawn before the trams fill up, sardines in a place with four tables, the ferry to Cacilhas for sunset. Stayed in Graça. Would go back for a month.", { date: ago(120), category: "Countries visited", tags: ["portugal"] }],
    ["travel", "memory", "Two weeks in Japan", "Tokyo, Kyoto, then the art islands. Naoshima was the highlight: the Chichu museum in the rain with almost nobody there. Best meal was a seven-seat soba counter in Kyoto.", { date: ago(400), category: "Travel memories", tags: ["japan"] }],
    ["travel", "memory", "Sunrise at Jökulsárlón", "Drove through the night from Vík. Blue ice on black sand and seals between the bergs. Coldest I have ever been and I did not care.", { date: ago(700), category: "Travel memories", tags: ["iceland"] }],
    ["travel", "note", "Patagonia itinerary, first draft", "Fly into Punta Arenas. Four days on the W trek in Torres del Paine, refugios booked six months ahead. Bus to El Calafate for Perito Moreno, then El Chaltén for Fitz Roy. Sixteen days door to door, best in late November.", { category: "Itineraries", tags: ["patagonia", "hiking"] }],
    ["travel", "note", "Places I still want to see", "Georgia for the mountains and the wine. Namibia for the dunes at Sossusvlei. The Faroe Islands in June. Oaxaca for the food. Kyoto again, in autumn this time.", { category: "Places to visit" }],

    // ── Personal
    ["personal", "note", "Journal: on saying no", "Turned down the panel invitation and felt guilty for an hour, then relieved for a week. Most of what I call obligation is just fear of being forgotten.", { category: "Journal" }],
    ["personal", "note", "How I like to work", "Deep work before 11, meetings after 2. Written briefs over calls. I think better on paper than on a screen. Coffee before 9, tea after. Window seat on trains, aisle on planes.", { category: "Preferences" }],
    ["personal", "note", "Morning routine, version three", "Up at 6:30, no phone until after the walk. Twenty minutes outside, then breakfast, then the one hard thing. Version two failed because it had nine steps.", { category: "Habits" }],
    ["personal", "note", "Reflection after the team offsite", "The team does not need me to have every answer. They need me to decide faster and explain why. Two people told me the same thing in different words.", { category: "Reflections" }],

    // ── Health
    ["health", "memory", "10 km run in 52:40", "Along the canal, negative split, felt strong after 7 km. Fastest this year.", { date: ago(3), category: "Fitness", tags: ["running"] }],
    ["health", "memory", "Slept 7h 40m with no screens after ten", "Read for half an hour instead. Woke up before the alarm for the first time in a month.", { date: ago(1), category: "Sleep" }],
    ["health", "memory", "Strength session: deadlift 100 kg for five", "First time at three figures. Form held on every rep. Squat still lags.", { date: ago(8), category: "Exercise", tags: ["strength"] }],
    ["health", "note", "What helps my sleep", "No caffeine after 1pm, bedroom at 18 degrees, phone charging in the hallway. Alcohol costs me about an hour of real sleep.", { category: "Wellness" }],

    // ── Learning
    ["learning", "note", "Book notes: Thinking in Systems", "Stocks change slowly even when flows change fast, which is why the bank balance lags every decision by a quarter. The highest leverage point is the goal of the system, not its parameters. Reread the chapter on delays before the next pricing change.", { category: "Books", tags: ["systems"] }],
    ["learning", "note", "Course notes: financial modelling for founders", "Week three covered cohort-based revenue. Model retention by signup month, never as one blended number. Sensitivity tables beat a single forecast.", { category: "Courses", tags: ["finance"] }],
    ["learning", "note", "Research: carbonation and shelf stability", "Tea polyphenols bind with iron in water and darken over time, so water has to be filtered below 0.1 ppm iron. Ascorbic acid slows oxidation but shifts the flavour. Dissolved oxygen at fill should be under 50 ppb.", { category: "Research", tags: ["beverage", "manufacturing"] }],
    ["learning", "project", "Spanish, twenty minutes a day", "Italki lesson on Tuesdays, podcast on the commute, one page of a novel at night.", { status: "active", progress: 35, category: "Skills", tags: ["spanish"] }],
    ["learning", "note", "Skills to build this year", "Negotiation, because every supplier contract costs me money. Reading a cash flow statement without help. Giving feedback in the first twenty-four hours.", { category: "Skills" }],
  ];
}

export async function seedSampleData(userId: string): Promise<number> {
  const rows = samples();
  await asUser(userId, async (sql) => {
    for (const [compartment, type, title, bodyText, extra] of rows) {
      await createItemWith(sql, userId, { compartment, type, title, body: bodyText, source: "sample", ...extra });
    }
    await sql.query("update public.user_preferences set sample_data_loaded = true, updated_at = now() where user_id = $1", [userId]);
  });
  return rows.length;
}

export async function clearSampleData(userId: string): Promise<number> {
  return asUser(userId, async (sql) => {
    let n = 0;
    for (const map of Object.values(TABLES)) {
      n += (await sql.query(`delete from public.${map.table} where source = 'sample' returning id`)).length;
    }
    return n;
  });
}
