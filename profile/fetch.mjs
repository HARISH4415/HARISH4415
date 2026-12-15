import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const OUT_PATH = path.join(__dirname, 'data', 'github.json');

const GRAPHQL_ENDPOINT = 'https://api.github.com/graphql';

const USER_QUERY = `
  query ProfileData($login: String!, $after: String) {
    user(login: $login) {
      login
      followers {
        totalCount
      }
      pullRequests {
        totalCount
      }
      issues {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        restrictedContributionsCount
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
      repositories(
        first: 100
        after: $after
        ownerAffiliations: OWNER
        privacy: PUBLIC
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        totalCount
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          name
          isFork
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

async function graphqlRequest(token, query, variables) {
  const res = await fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'harish4415-profile-cards',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log('No GITHUB_TOKEN set; skipping GitHub GraphQL fetch (exiting cleanly).');
    process.exit(0);
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const login = config.username;

  let after = null;
  let userSnapshot = null;
  const allRepos = [];

  do {
    const data = await graphqlRequest(token, USER_QUERY, { login, after });
    if (!data?.user) {
      throw new Error(`GitHub user "${login}" not found.`);
    }
    if (!userSnapshot) {
      userSnapshot = data.user;
    }
    const repoConn = data.user.repositories;
    if (repoConn?.nodes) {
      allRepos.push(...repoConn.nodes);
    }
    after = repoConn?.pageInfo?.hasNextPage ? repoConn.pageInfo.endCursor : null;
  } while (after);

  let totalStars = 0;
  const languageTotals = new Map();

  for (const repo of allRepos) {
    totalStars += repo.stargazerCount || 0;
    if (repo.isFork) continue;
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name) continue;
      const prev = languageTotals.get(name) || { name, color: edge.node.color || '#888888', size: 0 };
      prev.size += edge.size || 0;
      languageTotals.set(name, prev);
    }
  }

  const languages = Array.from(languageTotals.values())
    .sort((a, b) => b.size - a.size);

  const contrib = userSnapshot.contributionsCollection;
  const weeks = contrib?.contributionCalendar?.weeks || [];
  const days = weeks.flatMap((w) => w.contributionDays || []);

  const payload = {
    fetchedAt: new Date().toISOString(),
    username: userSnapshot.login,
    stats: {
      commits: (contrib?.totalCommitContributions || 0) + (contrib?.restrictedContributionsCount || 0),
      prs: userSnapshot.pullRequests?.totalCount ?? contrib?.totalPullRequestContributions ?? 0,
      issues: userSnapshot.issues?.totalCount ?? contrib?.totalIssueContributions ?? 0,
      stars: totalStars,
      repos: userSnapshot.repositories?.totalCount ?? allRepos.length,
      followers: userSnapshot.followers?.totalCount ?? 0,
    },
    calendar: {
      totalContributions: contrib?.contributionCalendar?.totalContributions ?? 0,
      weeks,
      days,
    },
    languages,
  };

  await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
  await fs.writeFile(OUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub data for ${login} to ${path.relative(ROOT, OUT_PATH)}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
