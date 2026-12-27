import { describe, expect, it, afterEach } from 'vitest';
import {
  addAuctionTeam,
  addAuctionTeamPlayer,
  appendAuctionChatMessage,
  createAuctionStream,
  deleteAuctionStream,
  deleteAuctionTeam,
  listAuctionChatMessages,
  listAuctionStreams,
  parseYouTubeVideoId,
  removeAuctionTeamPlayer,
  updateAuctionStream,
  updateAuctionTeam,
} from '../../packages/api/src/services/auctionStreamStore';

const createdIds: string[] = [];

afterEach(async () => {
  while (createdIds.length > 0) {
    const id = createdIds.pop();
    if (id) await deleteAuctionStream(id);
  }
});

describe('parseYouTubeVideoId', () => {
  it('parses standard, live, short, embed, and raw 11-char IDs', () => {
    expect(parseYouTubeVideoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeVideoId('https://youtube.com/live/dQw4w9WgXcQ?feature=share')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('rejects invalid URLs and non-YouTube domains', () => {
    expect(parseYouTubeVideoId('')).toBeNull();
    expect(parseYouTubeVideoId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseYouTubeVideoId('not-a-valid-id')).toBeNull();
  });
});

describe('auctionStreamStore lifecycle, teams & chat', () => {
  it('creates, sorts (live > upcoming > ended), updates, and deletes streams cleanly', async () => {
    const ended = await createAuctionStream({
      title: 'Past Replay',
      youtubeUrl: 'https://youtu.be/aaaaaaaaaaa',
      status: 'ended',
    });
    const upcoming = await createAuctionStream({
      title: 'Next Up',
      youtubeUrl: 'https://youtu.be/bbbbbbbbbbb',
      status: 'upcoming',
    });
    const live = await createAuctionStream({
      title: 'Live Auction',
      youtubeUrl: 'https://youtube.com/live/ccccccccccc',
      status: 'live',
    });

    expect(ended.stream && upcoming.stream && live.stream).toBeTruthy();
    createdIds.push(ended.stream!.id, upcoming.stream!.id, live.stream!.id);

    const list = await listAuctionStreams();
    expect(list.slice(0, 3).map((s) => s.status)).toEqual(['live', 'upcoming', 'ended']);

    const patched = await updateAuctionStream(upcoming.stream!.id, { status: 'live', title: 'Now Live' });
    expect(patched.stream?.status).toBe('live');
    expect(patched.stream?.title).toBe('Now Live');
  });

  it('supports multi-admin team and player updates without overwriting on stream status changes', async () => {
    const created = await createAuctionStream({
      title: 'Multi Admin Stream',
      youtubeUrl: 'dQw4w9WgXcQ',
      status: 'live',
    });
    const id = created.stream!.id;
    createdIds.push(id);

    // Admin 2 adds team
    const t1 = await addAuctionTeam(id, { name: 'Royal Strikers', color: '#f5b83d' });
    expect(t1.team?.shortCode).toBe('RS');
    expect(t1.stream?.teams?.length).toBe(1);

    // Duplicate team guard
    const dup = await addAuctionTeam(id, { name: 'royal strikers' });
    expect(dup.error).toBeTruthy();

    // Admin 2 renames team & adds player
    const renamed = await updateAuctionTeam(id, t1.team!.id, { name: 'Mumbai Lions' });
    expect(renamed.team?.name).toBe('Mumbai Lions');
    expect(renamed.team?.shortCode).toBe('ML');

    const addedPlayer = await addAuctionTeamPlayer(id, t1.team!.id, 'Rohit');
    expect(addedPlayer.player?.name).toBe('Rohit');
    expect(addedPlayer.stream?.teams?.[0].players.length).toBe(1);

    // Admin 1 ends stream — teams & players MUST stay intact!
    const ended = await updateAuctionStream(id, { status: 'ended' });
    expect(ended.stream?.status).toBe('ended');
    expect(ended.stream?.teams?.[0].name).toBe('Mumbai Lions');
    expect(ended.stream?.teams?.[0].players[0].name).toBe('Rohit');

    // Remove player and team cleanly
    const removedPlayer = await removeAuctionTeamPlayer(id, t1.team!.id, addedPlayer.player!.id);
    expect(removedPlayer.stream?.teams?.[0].players.length).toBe(0);

    const removedTeam = await deleteAuctionTeam(id, t1.team!.id);
    expect(removedTeam.stream?.teams?.length).toBe(0);
  });

  it('persists live chat messages idempotently and cleans up on stream delete', async () => {
    const created = await createAuctionStream({
      title: 'Chat Test Stream',
      youtubeUrl: 'dQw4w9WgXcQ',
      status: 'live',
    });
    const id = created.stream!.id;
    createdIds.push(id);

    const first = await appendAuctionChatMessage(id, 'Rahul', 'Excited for the auction!', 'msg_abc12345');
    expect(first.message?.author).toBe('Rahul');
    expect(first.duplicate).toBeUndefined();

    // Duplicate clientId must be ignored idempotently
    const dup = await appendAuctionChatMessage(id, 'Rahul', 'Excited for the auction!', 'msg_abc12345');
    expect(dup.duplicate).toBe(true);

    const msgs = await listAuctionChatMessages(id);
    expect(msgs.length).toBe(1);

    await deleteAuctionStream(id);
    const afterDelete = await listAuctionChatMessages(id);
    expect(afterDelete.length).toBe(0);
  });
});
