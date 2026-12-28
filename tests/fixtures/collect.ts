// Page fixtures for the Collect data page script. Each is the inner HTML of
// <body>, shaped like a real kind of page rather than like the detector.

const AUTHORS = ['Jane Doe', 'Marco Rossi', 'Aiko Tanaka'];

export interface FeedOptions {
  posts?: number;
  firstId?: number; // newest post id; ids count down
  pinned?: boolean; // the first post carries a "Pinned" badge and the oldest id
  batches?: number; // split posts across this many containers
}

export function feedPost(id: number, i: number, opts: { pinned?: boolean } = {}): string {
  const author = AUTHORS[i % AUTHORS.length]!;
  const image = i % 2 === 0
    ? `<img class="post-image" data-src="/img/post-${id}.png" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="">`
    : '';
  const video = i === 3 ? `<video class="post-video" poster="/img/video-${id}.png" src="blob:x"></video>` : '';
  return `
  <div class="post" data-urn="urn:activity:${id}">
    <div class="post-header">
      <img class="avatar" src="/img/avatar-${i % 3}.png" width="48" height="48" alt="">
      <a class="author" href="/in/${author.toLowerCase().replace(' ', '-')}">${author}</a>
      ${opts.pinned ? '<span class="badge">Pinned</span>' : ''}
      <time datetime="2026-12-${String(20 - (i % 15)).padStart(2, '0')}T09:00:00Z">${i + 1}d</time>
      <span class="sr-only">${author} posted this</span>
    </div>
    <div class="post-text"><span>Post ${id}: notes on growing a small team.</span><br><span>Second line with the detail that makes this post ${id} worth saving.</span></div>
    ${image}${video}
    <a class="permalink" href="/posts/${id}?trk=feed&amp;utm_source=x">Open</a>
    <div class="counts"><span class="likes">${10 + i * 7}</span></div>
    <div class="actions"><button>Like</button><button>Comment</button><button>Share</button></div>
  </div>`;
}

export function feedPage(opts: FeedOptions = {}): string {
  const n = opts.posts ?? 8;
  const first = opts.firstId ?? 1000 + n;
  const posts: string[] = [];
  for (let i = 0; i < n; i++) {
    const pinned = opts.pinned && i === 0;
    // A pinned post is old: it keeps its place at the top above newer posts.
    const id = pinned ? 900 : first - i;
    posts.push(feedPost(id, i, { pinned }));
  }
  const batches = opts.batches ?? 1;
  const per = Math.ceil(posts.length / batches);
  const containers: string[] = [];
  for (let b = 0; b < batches; b++) {
    containers.push(`<div class="feed-batch">${posts.slice(b * per, (b + 1) * per).join('')}</div>`);
  }
  return `
  <header class="top"><nav><ul>
    <li><a href="/">Home</a></li><li><a href="/network">My network</a></li>
    <li><a href="/jobs">Jobs</a></li><li><a href="/messaging">Messaging</a></li>
  </ul></nav></header>
  <main><div class="feed">${containers.join('')}</div></main>
  <aside><ul class="suggestions">
    <li><a href="/in/a">Someone A</a></li><li><a href="/in/b">Someone B</a></li><li><a href="/in/c">Someone C</a></li>
  </ul></aside>`;
}

const VENDORS = ['Northgate', 'Brightline', 'Acme Supply', 'Delta Office', 'Northgate', 'Kestrel', 'Brightline', 'Orbit'];

export function invoicesPage(): string {
  const rows = VENDORS.map((v, i) => `
    <tr>
      <td>${v}</td>
      <td>INV-2026-07${String(i + 10)}</td>
      <td>2026-07-${String(i + 10)}</td>
      <td>€${(1200 + i * 135.5).toFixed(2)}</td>
      <td><a href="/invoices/${i + 1}.pdf">Download</a></td>
    </tr>`).join('');
  return `
  <nav class="side"><a href="/">Dashboard</a><a href="/invoices">Invoices</a><a href="/vendors">Vendors</a></nav>
  <h1>Invoices</h1>
  <table class="invoices">
    <thead><tr><th>Vendor</th><th>Number</th><th>Date</th><th>Amount</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

export function newsPage(): string {
  const stories = Array.from({ length: 6 }, (_, i) => `
    <article class="story">
      <h2><a href="https://news.example/story/${i + 1}">Headline number ${i + 1} about the economy</a></h2>
      <p class="summary">A summary of story ${i + 1} that runs long enough to read like a real paragraph of news text, with detail.</p>
      <span class="source">Source ${i % 2 === 0 ? 'Reuters' : 'AP'}</span>
      <time datetime="2026-12-2${i}">Dec 2${i}</time>
    </article>`).join('');
  const tags = ['economy', 'world', 'tech', 'sport', 'culture', 'science', 'health', 'travel', 'food', 'cars']
    .map((t) => `<a class="tag" href="/tag/${t}">${t}</a>`).join('');
  return `
  <header><nav><ul>${['World', 'Business', 'Tech', 'Sport', 'Culture', 'Opinion'].map((s) => `<li><a href="/${s}">${s}</a></li>`).join('')}</ul></nav></header>
  <div class="tags">${tags}</div>
  <section class="stories">${stories}</section>
  <footer><ul>${['About', 'Contact', 'Careers', 'Terms', 'Privacy'].map((s) => `<li><a href="/${s}">${s}</a></li>`).join('')}</ul></footer>`;
}

// Stories spread over table rows, as Hacker News lays them out: a title row,
// a row of details, a gap. One story is an advert, with no points or comments.
export function splitRowsPage(): string {
  const story = (i: number) => `
    <tr class="athing submission" id="4900${i}"><td align="right" class="title"><span class="rank">${i}.</span></td>
      <td class="votelinks"><center><a href="/vote?id=4900${i}"><div class="votearrow" title="upvote"></div></a></center></td>
      <td class="title"><span class="titleline"><a href="https://site${i}.example/a">Story number ${i}</a><span class="sitebit comhead"> (<a href="/from?site=site${i}"><span class="sitestr">site${i}.example</span></a>)</span></span></td></tr>
    <tr><td colspan="2"></td><td class="subtext">${i === 4 ? '<span class="age"><a href="/item?id=49004">1 hour ago</a></span>' : `<span class="subline">
      <span class="score">${i * 11} points</span> by <a href="/user?id=ann${i}" class="hnuser">ann${i}</a> <span class="age"><a href="/item?id=4900${i}">${i} hours ago</a></span>
      | <a href="/hide?id=4900${i}">hide</a> | <a href="/item?id=4900${i}">${i * 3} comments</a></span>`}</td></tr>
    <tr class="spacer" style="height:5px"></tr>`;
  return `<center><table id="hnmain"><tbody><tr><td><table><tbody>${[1, 2, 3, 4, 5, 6, 7, 8].map(story).join('')}
    <tr class="morespace" style="height:10px"></tr><tr><td colspan="2"></td><td class="title"><a href="?p=2" class="morelink">More</a></td></tr></tbody></table></td></tr></tbody></table></center>`;
}
