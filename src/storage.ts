import { get, set, del } from 'idb-keyval';

export interface Article {
  id: string;
  title: string;
  link: string;
  pubDate: string;
  content: string;
  source: string;
  fullText?: string;
  image?: string;
  bodyImages?: string[];
}

export interface Digest {
  type: 'morning' | 'evening';
  date: string;
  articles: Article[];
  entertainment?: Article[];
}

const DIGEST_KEY = 'current_digest';

export async function saveDigest(digest: Digest) {
  await set(DIGEST_KEY, digest);
}

export async function loadDigest(): Promise<Digest | null> {
  return await get(DIGEST_KEY);
}

export async function clearDigest() {
  await del(DIGEST_KEY);
}
