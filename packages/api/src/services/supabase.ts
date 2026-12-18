import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

const isPlaceholderSupabase =
  !supabaseUrl ||
  !supabaseKey ||
  !/^https?:\/\//i.test(supabaseUrl) ||
  /your-project\.supabase\.co|example\.com/i.test(supabaseUrl) ||
  /your-service-role-key|your-anon-key/i.test(supabaseKey);

export const isLocalSupabaseFallback = isPlaceholderSupabase;

const LOCAL_DB_PATH = '/tmp/gullycast-preview-db-v3.json';

type Row = Record<string, any>;
type DbTables = Record<string, Row[]>;

const DEMO_ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const DEMO_FAN_ID = '00000000-0000-4000-8000-000000000002';

const MATCH_LIVE_1 = '11111111-1111-4111-8111-111111111101';
const MATCH_LIVE_2 = '11111111-1111-4111-8111-111111111102';
const MATCH_UPCOMING_1 = '11111111-1111-4111-8111-111111111103';
const MATCH_DONE_1 = '11111111-1111-4111-8111-111111111104';

const TOURNAMENT_1 = '22222222-2222-4222-8222-222222222201';
const TOURNAMENT_2 = '22222222-2222-4222-8222-222222222202';

function createSeedTables(): DbTables {
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  const adminHash = bcrypt.hashSync('Admin123', 10);
  const fanHash = bcrypt.hashSync('Fan12345', 10);

  const squadAndheri = ['Rohan Sharma', 'Aarav Patel', 'Siddharth Nair', 'Karan Mehta', 'Vikram Joshi', 'Pratik Sawant', 'Nikhil Desai', 'Omkar Kulkarni'];
  const squadBandra = ['Kabir Shaikh', 'Zaid Khan', 'Rishabh Verma', 'Devansh Rao', 'Harshvardhan Gill', 'Yash Pawar', 'Sahil Kadam', 'Tushar More'];
  const squadDadar = ['Aditya Shinde', 'Pranav Gokhale', 'Tejas Deshmukh', 'Sanket Joshi', 'Mayur Chavan', 'chinmay Rane', 'Varun Shetty', 'Gaurav Patil'];
  const squadPowai = ['Arjun Malhotra', 'Kunal Kapoor', 'Neeraj Tiwari', 'Manish Yadav', 'Deepak Chauhan', 'Vivek Mishra', 'Shubham Dubey', 'Ankit Singh'];

  const liveScore1 = {
    battingTeam: 'Andheri Strikers',
    bowlingTeam: 'Bandra Blasters',
    battingSide: 'home',
    runs: 68,
    wickets: 2,
    overs: 5.4,
    legalBalls: 34,
    totalOvers: 8,
    maxWickets: 7,
    lastManBats: false,
    matchType: 'Box Cricket',
    inning: 1,
    target: null,
    batter1Name: 'Rohan Sharma',
    batter1Runs: 34,
    batter1Balls: 17,
    batter1Fours: 3,
    batter1Sixes: 2,
    batter2Name: 'Siddharth Nair',
    batter2Runs: 18,
    batter2Balls: 10,
    batter2Fours: 2,
    batter2Sixes: 1,
    bowlerName: 'Zaid Khan',
    bowlerOvers: 1.4,
    bowlerLegalBalls: 10,
    bowlerRuns: 19,
    bowlerWickets: 1,
    lastBalls: ['1', '4', '0', '6', '2', '4'],
    crr: 12.0,
    rrr: 0,
    partnership: 39,
    partnershipBalls: 19,
    last5OversRuns: 56,
    lastWicket: 'Aarav Patel 12 (7b)',
    tossInfo: 'Andheri Strikers won the toss & elected to bat',
    freeHit: false,
    pendingBatterSlot: null,
    pendingBowler: false,
    dismissedBatters: ['Aarav Patel', 'Karan Mehta'],
    retiredBatters: [],
    battingCard: {
      'Rohan Sharma': { name: 'Rohan Sharma', runs: 34, balls: 17, fours: 3, sixes: 2, out: false },
      'Aarav Patel': { name: 'Aarav Patel', runs: 12, balls: 7, fours: 2, sixes: 0, out: true, dismissalText: 'caught b Kabir Shaikh' },
      'Karan Mehta': { name: 'Karan Mehta', runs: 2, balls: 3, fours: 0, sixes: 0, out: true, dismissalText: 'bowled b Zaid Khan' },
      'Siddharth Nair': { name: 'Siddharth Nair', runs: 18, balls: 10, fours: 2, sixes: 1, out: false },
    },
    bowlingCard: {
      'Kabir Shaikh': { name: 'Kabir Shaikh', legalBalls: 12, overs: 2, runs: 24, wickets: 1, wides: 1, noBalls: 0, maidens: 0 },
      'Rishabh Verma': { name: 'Rishabh Verma', legalBalls: 12, overs: 2, runs: 25, wickets: 0, wides: 1, noBalls: 0, maidens: 0 },
      'Zaid Khan': { name: 'Zaid Khan', legalBalls: 10, overs: 1.4, runs: 19, wickets: 1, wides: 0, noBalls: 0, maidens: 0 },
    },
    extras: { total: 2, wides: 2, noBalls: 0, byes: 0, legByes: 0 },
    firstInningSummary: null,
    matchOver: false,
    resultText: '',
    seq: 36,
    ballEvents: [],
  };

  const liveScore2 = {
    battingTeam: 'Powai Panthers',
    bowlingTeam: 'Dadar Royals',
    battingSide: 'away',
    runs: 84,
    wickets: 4,
    overs: 8.1,
    legalBalls: 49,
    totalOvers: 10,
    maxWickets: 7,
    lastManBats: false,
    matchType: 'T10',
    inning: 2,
    target: 103,
    batter1Name: 'Arjun Malhotra',
    batter1Runs: 41,
    batter1Balls: 22,
    batter1Fours: 4,
    batter1Sixes: 2,
    batter2Name: 'Neeraj Tiwari',
    batter2Runs: 15,
    batter2Balls: 9,
    batter2Fours: 1,
    batter2Sixes: 1,
    bowlerName: 'Aditya Shinde',
    bowlerOvers: 1.1,
    bowlerLegalBalls: 7,
    bowlerRuns: 14,
    bowlerWickets: 2,
    lastBalls: ['2', '6', '1', 'W', '4', '1'],
    crr: 10.29,
    rrr: 10.36,
    partnership: 24,
    partnershipBalls: 11,
    last5OversRuns: 48,
    lastWicket: 'Kunal Kapoor 19 (12b)',
    tossInfo: 'Dadar Royals won the toss & elected to bat',
    freeHit: false,
    pendingBatterSlot: null,
    pendingBowler: false,
    dismissedBatters: ['Kunal Kapoor', 'Manish Yadav', 'Deepak Chauhan', 'Vivek Mishra'],
    retiredBatters: [],
    battingCard: {
      'Arjun Malhotra': { name: 'Arjun Malhotra', runs: 41, balls: 22, fours: 4, sixes: 2, out: false },
      'Kunal Kapoor': { name: 'Kunal Kapoor', runs: 19, balls: 12, fours: 2, sixes: 1, out: true, dismissalText: 'caught b Aditya Shinde' },
      'Neeraj Tiwari': { name: 'Neeraj Tiwari', runs: 15, balls: 9, fours: 1, sixes: 1, out: false },
    },
    bowlingCard: {
      'Aditya Shinde': { name: 'Aditya Shinde', legalBalls: 7, overs: 1.1, runs: 14, wickets: 2, wides: 0, noBalls: 0, maidens: 0 },
      'Pranav Gokhale': { name: 'Pranav Gokhale', legalBalls: 18, overs: 3, runs: 28, wickets: 1, wides: 1, noBalls: 0, maidens: 0 },
      'Tejas Deshmukh': { name: 'Tejas Deshmukh', legalBalls: 24, overs: 4, runs: 42, wickets: 1, wides: 2, noBalls: 0, maidens: 0 },
    },
    extras: { total: 4, wides: 3, noBalls: 1, byes: 0, legByes: 0 },
    firstInningSummary: {
      inning: 1,
      battingSide: 'home',
      battingTeam: 'Dadar Royals',
      bowlingTeam: 'Powai Panthers',
      runs: 102,
      wickets: 5,
      legalBalls: 60,
      overs: 10,
      crr: 10.2,
      battingCard: {
        'Aditya Shinde': { name: 'Aditya Shinde', runs: 38, balls: 21, fours: 3, sixes: 2, out: true, dismissalText: 'bowled b Manish Yadav' },
        'Pranav Gokhale': { name: 'Pranav Gokhale', runs: 29, balls: 18, fours: 3, sixes: 1, out: false },
        'Tejas Deshmukh': { name: 'Tejas Deshmukh', runs: 21, balls: 13, fours: 2, sixes: 1, out: true, dismissalText: 'caught b Arjun Malhotra' },
      },
      bowlingCard: {
        'Manish Yadav': { name: 'Manish Yadav', legalBalls: 18, overs: 3, runs: 26, wickets: 2, wides: 0, noBalls: 0, maidens: 0 },
        'Arjun Malhotra': { name: 'Arjun Malhotra', legalBalls: 18, overs: 3, runs: 31, wickets: 2, wides: 1, noBalls: 0, maidens: 0 },
      },
      extras: { total: 5, wides: 4, noBalls: 1, byes: 0, legByes: 0 },
    },
    matchOver: false,
    resultText: '',
    seq: 52,
    ballEvents: [],
  };

  const completedScore = {
    battingTeam: 'Powai Panthers',
    bowlingTeam: 'Andheri Strikers',
    battingSide: 'away',
    runs: 82,
    wickets: 6,
    overs: 8,
    legalBalls: 48,
    totalOvers: 8,
    maxWickets: 7,
    lastManBats: false,
    matchType: 'Box Cricket',
    inning: 2,
    target: 97,
    batter1Name: 'Kunal Kapoor',
    batter1Runs: 28,
    batter1Balls: 16,
    batter1Fours: 2,
    batter1Sixes: 2,
    batter2Name: 'Ankit Singh',
    batter2Runs: 11,
    batter2Balls: 8,
    batter2Fours: 1,
    batter2Sixes: 0,
    bowlerName: 'Vikram Joshi',
    bowlerOvers: 2,
    bowlerLegalBalls: 12,
    bowlerRuns: 15,
    bowlerWickets: 3,
    lastBalls: ['1', '0', 'W', '2', '4', '1'],
    crr: 10.25,
    rrr: 0,
    partnership: 19,
    partnershipBalls: 10,
    last5OversRuns: 49,
    lastWicket: 'Arjun Malhotra 31 (17b)',
    tossInfo: 'Andheri Strikers won the toss & elected to bat',
    freeHit: false,
    matchOver: true,
    resultText: 'Andheri Strikers won by 14 runs',
    battingCard: {
      'Arjun Malhotra': { name: 'Arjun Malhotra', runs: 31, balls: 17, fours: 3, sixes: 2, out: true, dismissalText: 'caught b Vikram Joshi' },
      'Kunal Kapoor': { name: 'Kunal Kapoor', runs: 28, balls: 16, fours: 2, sixes: 2, out: false },
      'Ankit Singh': { name: 'Ankit Singh', runs: 11, balls: 8, fours: 1, sixes: 0, out: false },
    },
    bowlingCard: {
      'Vikram Joshi': { name: 'Vikram Joshi', legalBalls: 12, overs: 2, runs: 15, wickets: 3, wides: 0, noBalls: 0, maidens: 0 },
      'Omkar Kulkarni': { name: 'Omkar Kulkarni', legalBalls: 18, overs: 3, runs: 31, wickets: 2, wides: 1, noBalls: 0, maidens: 0 },
    },
    firstInningSummary: {
      inning: 1,
      battingSide: 'home',
      battingTeam: 'Andheri Strikers',
      bowlingTeam: 'Powai Panthers',
      runs: 96,
      wickets: 4,
      legalBalls: 48,
      overs: 8,
      crr: 12.0,
      battingCard: {
        'Rohan Sharma': { name: 'Rohan Sharma', runs: 46, balls: 21, fours: 4, sixes: 3, out: false },
        'Siddharth Nair': { name: 'Siddharth Nair', runs: 27, balls: 15, fours: 3, sixes: 1, out: true, dismissalText: 'bowled b Manish Yadav' },
      },
      bowlingCard: {
        'Manish Yadav': { name: 'Manish Yadav', legalBalls: 12, overs: 2, runs: 22, wickets: 2, wides: 1, noBalls: 0, maidens: 0 },
      },
      extras: { total: 4, wides: 3, noBalls: 1, byes: 0, legByes: 0 },
    },
    seq: 98,
    ballEvents: [],
  };

  return {
    users: [
      {
        id: DEMO_ADMIN_ID,
        email: 'admin@gullycast.in',
        password_hash: adminHash,
        role: 'admin',
        email_verified: true,
        created_at: iso(-86400_000 * 7),
      },
      {
        id: DEMO_FAN_ID,
        email: 'fan@gullycast.in',
        password_hash: fanHash,
        role: 'viewer',
        email_verified: true,
        created_at: iso(-86400_000 * 5),
      },
    ],
    teams: [
      {
        id: '33333333-3333-4333-8333-333333333301',
        name: 'Andheri Strikers',
        short_name: 'AST',
        players: squadAndheri,
        logo_url: '',
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-86400_000 * 4),
      },
      {
        id: '33333333-3333-4333-8333-333333333302',
        name: 'Bandra Blasters',
        short_name: 'BBL',
        players: squadBandra,
        logo_url: '',
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-86400_000 * 4),
      },
      {
        id: '33333333-3333-4333-8333-333333333303',
        name: 'Dadar Royals',
        short_name: 'DDR',
        players: squadDadar,
        logo_url: '',
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-86400_000 * 3),
      },
      {
        id: '33333333-3333-4333-8333-333333333304',
        name: 'Powai Panthers',
        short_name: 'PWP',
        players: squadPowai,
        logo_url: '',
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-86400_000 * 3),
      },
    ],
    tournaments: [
      {
        id: TOURNAMENT_1,
        name: 'Mumbai Monsoon Turf Cup 2026',
        format: 'Box Cricket · 8 Overs',
        status: 'ongoing',
        start_date: iso(-86400_000 * 2),
        end_date: iso(86400_000 * 5),
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-86400_000 * 3),
      },
      {
        id: TOURNAMENT_2,
        name: 'Gully Premier League S4',
        format: 'T10 · Night Floodlights',
        status: 'upcoming',
        start_date: iso(86400_000 * 3),
        end_date: iso(86400_000 * 10),
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-86400_000 * 2),
      },
    ],
    turfs: [
      {
        id: '44444444-4444-4444-8444-444444444401',
        name: 'Bandra Box Arena',
        address: 'Link Road, Bandra West, Mumbai',
        city: 'Mumbai',
        price_per_hour: 1800,
        lat: 19.0607,
        lng: 72.8362,
        opening_time: '06:00',
        closing_time: '23:30',
        amenities: ['Floodlights', 'Drinking Water', 'Parking', 'Dugout'],
        is_active: true,
        created_at: iso(-86400_000 * 6),
      },
      {
        id: '44444444-4444-4444-8444-444444444402',
        name: 'Andheri Turf Park',
        address: 'Veera Desai Road, Andheri West, Mumbai',
        city: 'Mumbai',
        price_per_hour: 1500,
        lat: 19.1364,
        lng: 72.8321,
        opening_time: '06:00',
        closing_time: '23:00',
        amenities: ['FIFA Turf', 'Washrooms', 'Scoreboard Screen'],
        is_active: true,
        created_at: iso(-86400_000 * 5),
      },
      {
        id: '44444444-4444-4444-8444-444444444403',
        name: 'Dadar Floodlight Pitch',
        address: 'Shivaji Park Lane, Dadar West, Mumbai',
        city: 'Mumbai',
        price_per_hour: 1600,
        lat: 19.0278,
        lng: 72.8387,
        opening_time: '05:30',
        closing_time: '23:00',
        amenities: ['Night Lights', 'Cafeteria', 'Equipment Rental'],
        is_active: true,
        created_at: iso(-86400_000 * 4),
      },
    ],
    matches: [
      {
        id: MATCH_LIVE_1,
        title: 'Andheri Strikers vs Bandra Blasters',
        venue: 'Bandra Box Arena, Mumbai',
        status: 'live',
        match_date: iso(-1800_000),
        streaming_enabled: true,
        tournament_id: TOURNAMENT_1,
        total_overs: 8,
        match_type: 'Box Cricket',
        max_wickets: 7,
        last_man_bats: false,
        home_squad: squadAndheri,
        away_squad: squadBandra,
        live_score: liveScore1,
        reel_clips: [
          { ytVideoId: 'jfKfPfyJRdk', ytSeconds: 42, type: '6', label: 'Rohan Sharma massive 6 over mid-wicket', batter: 'Rohan Sharma' },
          { ytVideoId: 'jfKfPfyJRdk', ytSeconds: 95, type: 'W', label: 'Zaid Khan cleans up Karan Mehta', batter: 'Karan Mehta' },
        ],
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-3600_000),
      },
      {
        id: MATCH_LIVE_2,
        title: 'Dadar Royals vs Powai Panthers',
        venue: 'Dadar Floodlight Pitch, Mumbai',
        status: 'live',
        match_date: iso(-3200_000),
        streaming_enabled: true,
        tournament_id: TOURNAMENT_1,
        total_overs: 10,
        match_type: 'T10',
        max_wickets: 7,
        last_man_bats: false,
        home_squad: squadDadar,
        away_squad: squadPowai,
        live_score: liveScore2,
        reel_clips: [
          { ytVideoId: 'jfKfPfyJRdk', ytSeconds: 120, type: '4', label: 'Arjun Malhotra crisp cover drive for 4', batter: 'Arjun Malhotra' },
        ],
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-5400_000),
      },
      {
        id: MATCH_UPCOMING_1,
        title: 'Bandra Blasters vs Dadar Royals',
        venue: 'Andheri Turf Park, Mumbai',
        status: 'upcoming',
        match_date: iso(3 * 3600_000),
        streaming_enabled: true,
        tournament_id: TOURNAMENT_1,
        total_overs: 8,
        match_type: 'Box Cricket',
        max_wickets: 7,
        last_man_bats: false,
        home_squad: squadBandra,
        away_squad: squadDadar,
        live_score: null,
        reel_clips: [],
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-1200_000),
      },
      {
        id: MATCH_DONE_1,
        title: 'Andheri Strikers vs Powai Panthers',
        venue: 'Bandra Box Arena, Mumbai',
        status: 'completed',
        match_date: iso(-86400_000),
        streaming_enabled: false,
        tournament_id: TOURNAMENT_1,
        total_overs: 8,
        match_type: 'Box Cricket',
        max_wickets: 7,
        last_man_bats: false,
        home_squad: squadAndheri,
        away_squad: squadPowai,
        live_score: completedScore,
        reel_clips: [
          { ytVideoId: 'jfKfPfyJRdk', ytSeconds: 60, type: '6', label: 'Rohan Sharma match-winning six', batter: 'Rohan Sharma' },
        ],
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-86400_000 - 3600_000),
      },
    ],
    streams: [
      {
        id: '55555555-5555-4555-8555-555555555501',
        match_id: MATCH_LIVE_1,
        camera_name: 'Main Pitch Cam',
        rtmp_key: 'ast_bbl_main',
        stream_key: 'ast_bbl_main',
        hls_url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
        is_active: true,
        created_at: iso(-3000_000),
      },
      {
        id: '55555555-5555-4555-8555-555555555502',
        match_id: MATCH_LIVE_2,
        camera_name: 'Boundary Cam',
        rtmp_key: 'ddr_pwp_main',
        stream_key: 'ddr_pwp_main',
        hls_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
        is_active: true,
        created_at: iso(-3000_000),
      },
    ],
    highlights: [
      {
        id: '66666666-6666-4666-8666-666666666601',
        match_id: MATCH_LIVE_1,
        type: '6',
        label: 'Rohan Sharma launches a towering SIX over mid-wicket',
        yt_video_id: 'jfKfPfyJRdk',
        yt_seconds: 42,
        batter: 'Rohan Sharma',
        pinned: true,
        created_at: iso(-1200_000),
      },
      {
        id: '66666666-6666-4666-8666-666666666602',
        match_id: MATCH_LIVE_1,
        type: 'W',
        label: 'Zaid Khan yorker! Karan Mehta timber',
        yt_video_id: 'jfKfPfyJRdk',
        yt_seconds: 95,
        batter: 'Karan Mehta',
        pinned: true,
        created_at: iso(-900_000),
      },
      {
        id: '66666666-6666-4666-8666-666666666603',
        match_id: MATCH_LIVE_2,
        type: '4',
        label: 'Arjun Malhotra slices past point for FOUR',
        yt_video_id: 'jfKfPfyJRdk',
        yt_seconds: 120,
        batter: 'Arjun Malhotra',
        pinned: false,
        created_at: iso(-600_000),
      },
    ],
    ball_history: [
      { id: '77777777-7777-4777-8777-777777777701', match_id: MATCH_LIVE_1, inning: 1, over_label: 6, ball: '1', bowler_name: 'Zaid Khan', batter1_name: 'Rohan Sharma', batter1_runs: 26, batter2_name: 'Siddharth Nair', batter2_runs: 14, created_at: iso(-300_000) },
      { id: '77777777-7777-4777-8777-777777777702', match_id: MATCH_LIVE_1, inning: 1, over_label: 6, ball: '4', bowler_name: 'Zaid Khan', batter1_name: 'Siddharth Nair', batter1_runs: 18, batter2_name: 'Rohan Sharma', batter2_runs: 26, created_at: iso(-240_000) },
      { id: '77777777-7777-4777-8777-777777777703', match_id: MATCH_LIVE_1, inning: 1, over_label: 6, ball: '6', bowler_name: 'Zaid Khan', batter1_name: 'Rohan Sharma', batter1_runs: 32, batter2_name: 'Siddharth Nair', batter2_runs: 18, created_at: iso(-180_000) },
      { id: '77777777-7777-4777-8777-777777777704', match_id: MATCH_LIVE_1, inning: 1, over_label: 6, ball: '2', bowler_name: 'Zaid Khan', batter1_name: 'Rohan Sharma', batter1_runs: 34, batter2_name: 'Siddharth Nair', batter2_runs: 18, created_at: iso(-120_000) },
    ],
    match_summaries: [
      {
        id: '88888888-8888-4888-8888-888888888801',
        match_id: MATCH_DONE_1,
        match_title: 'Andheri Strikers vs Powai Panthers',
        score: completedScore,
        highlights: [
          { id: 'arch-1', type: '6', label: 'Rohan Sharma match-winning six', ytVideoId: 'jfKfPfyJRdk', ytSeconds: 60, batter: 'Rohan Sharma' },
        ],
        created_at: iso(-86400_000),
      },
    ],
    scorers: [
      {
        id: '99999999-9999-4999-8999-999999999901',
        match_id: MATCH_LIVE_1,
        name: 'Sameer Kulkarni',
        email: 'fan@gullycast.in',
        is_active: true,
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-3600_000),
      },
    ],
    advertisements: [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        title: 'Bandra Sports Zone · 20% Off Cricket Bats',
        advertiser_name: 'Bandra Sports Zone',
        image_url: 'https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=800&q=70',
        link_url: 'https://gullycast.in',
        status: 'approved',
        is_active: true,
        payment_status: 'paid',
        amount_paid: 499,
        impressions: 124,
        taps: 18,
        created_by: DEMO_ADMIN_ID,
        created_at: iso(-86400_000),
      },
    ],
    chat_messages: [
      { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', match_id: MATCH_LIVE_1, username: 'Aakash', message: 'Rohan Sharma on fire tonight! 🔥', created_at: iso(-240_000) },
      { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', match_id: MATCH_LIVE_1, username: 'Neha', message: 'Bandra bowlers need a wicket fast!', created_at: iso(-120_000) },
    ],
    challenge_messages: [
      { id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', username: 'Vikram', teamName: 'Andheri Strikers', location: 'Andheri West, Mumbai', lat: 19.1364, lng: 72.8321, message: 'Looking for an 8-over box cricket friendly this Saturday 8 PM!', type: 'challenge', created_at: iso(-1800_000) },
    ],
    admin_notifications: [],
    moderation_reports: [],
    audit_logs: [],
    admin_settings: [],
    fcm_tokens: [],
    reel_cache: [],
  };
}

let memoryTables: DbTables | null = null;

function loadLocalDb(): DbTables {
  if (memoryTables) return memoryTables;
  try {
    if (fs.existsSync(LOCAL_DB_PATH)) {
      const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.matches)) {
        memoryTables = parsed;
        return memoryTables!;
      }
    }
  } catch {}
  memoryTables = createSeedTables();
  saveLocalDb();
  return memoryTables;
}

function saveLocalDb() {
  if (!memoryTables) return;
  try {
    fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(memoryTables), 'utf8');
  } catch {}
}

function getTable(name: string): Row[] {
  const db = loadLocalDb();
  if (!db[name]) db[name] = [];
  return db[name];
}

function pickCols(row: Row, selectCols?: string): Row {
  if (!selectCols || selectCols.trim() === '*' || selectCols.includes('(')) return { ...row };
  const cols = selectCols.split(',').map((c) => c.trim()).filter(Boolean);
  if (cols.length === 0 || cols.includes('*')) return { ...row };
  const out: Row = {};
  for (const c of cols) {
    if (c in row) out[c] = row[c];
  }
  return out;
}

function createLocalSupabaseFallback(): any {
  console.warn('[Gullycast] Supabase env vars not set — using stateful local preview database');

  const buildQuery = (tableName: string) => {
    let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let selectCols = '*';
    let selectOpts: { count?: string; head?: boolean } = {};
    let payload: any = null;
    let upsertConflict = 'id';
    const filters: Array<(row: Row) => boolean> = [];
    const orders: Array<{ col: string; ascending: boolean }> = [];
    let limitCount: number | null = null;
    let rangeBounds: [number, number] | null = null;
    let singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

    const execute = async () => {
      const rows = getTable(tableName);

      if (op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Row[] = items.map((item) => ({
          id: item.id || crypto.randomUUID(),
          created_at: item.created_at || new Date().toISOString(),
          ...item,
        }));
        rows.push(...inserted);
        saveLocalDb();
        const mapped = inserted.map((r) => pickCols(r, selectCols));
        if (singleMode === 'single' || singleMode === 'maybeSingle') {
          return { data: mapped[0] ?? null, error: null, count: mapped.length };
        }
        return { data: mapped, error: null, count: mapped.length };
      }

      if (op === 'upsert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const resultRows: Row[] = [];
        for (const item of items) {
          const matchIdx = rows.findIndex((r) => r[upsertConflict] !== undefined && r[upsertConflict] === item[upsertConflict]);
          if (matchIdx >= 0) {
            rows[matchIdx] = { ...rows[matchIdx], ...item };
            resultRows.push(rows[matchIdx]);
          } else {
            const created = {
              id: item.id || crypto.randomUUID(),
              created_at: item.created_at || new Date().toISOString(),
              ...item,
            };
            rows.push(created);
            resultRows.push(created);
          }
        }
        saveLocalDb();
        const mapped = resultRows.map((r) => pickCols(r, selectCols));
        if (singleMode === 'single' || singleMode === 'maybeSingle') {
          return { data: mapped[0] ?? null, error: null, count: mapped.length };
        }
        return { data: mapped, error: null, count: mapped.length };
      }

      const matches = (r: Row) => filters.every((fn) => fn(r));

      if (op === 'update') {
        const updated: Row[] = [];
        for (let i = 0; i < rows.length; i++) {
          if (matches(rows[i])) {
            rows[i] = { ...rows[i], ...payload };
            updated.push(rows[i]);
          }
        }
        saveLocalDb();
        const mapped = updated.map((r) => pickCols(r, selectCols));
        if (singleMode === 'single') {
          return mapped[0]
            ? { data: mapped[0], error: null, count: mapped.length }
            : { data: null, error: { message: 'Row not found' }, count: 0 };
        }
        if (singleMode === 'maybeSingle') {
          return { data: mapped[0] ?? null, error: null, count: mapped.length };
        }
        return { data: mapped, error: null, count: mapped.length };
      }

      if (op === 'delete') {
        const removed: Row[] = [];
        const kept: Row[] = [];
        for (const r of rows) {
          if (matches(r)) removed.push(r);
          else kept.push(r);
        }
        const db = loadLocalDb();
        db[tableName] = kept;
        saveLocalDb();
        return { data: removed.map((r) => pickCols(r, selectCols)), error: null, count: removed.length };
      }

      // SELECT
      let result = rows.filter(matches);
      const totalCount = result.length;

      if (orders.length > 0) {
        result = [...result].sort((a, b) => {
          for (const { col, ascending } of orders) {
            const av = a[col];
            const bv = b[col];
            if (av === bv) continue;
            if (av == null) return ascending ? -1 : 1;
            if (bv == null) return ascending ? 1 : -1;
            const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
            if (cmp !== 0) return ascending ? cmp : -cmp;
          }
          return 0;
        });
      }

      if (rangeBounds) {
        result = result.slice(rangeBounds[0], rangeBounds[1] + 1);
      } else if (limitCount !== null) {
        result = result.slice(0, limitCount);
      }

      if (selectOpts.head) {
        return { data: null, error: null, count: totalCount };
      }

      const mapped = result.map((r) => pickCols(r, selectCols));
      if (singleMode === 'single') {
        if (mapped.length === 0) return { data: null, error: { message: 'Row not found', code: 'PGRST116' }, count: 0 };
        return { data: mapped[0], error: null, count: totalCount };
      }
      if (singleMode === 'maybeSingle') {
        return { data: mapped[0] ?? null, error: null, count: totalCount };
      }
      return { data: mapped, error: null, count: totalCount };
    };

    const builder: any = {
      select(cols = '*', opts?: { count?: string; head?: boolean }) {
        selectCols = cols;
        if (opts) selectOpts = opts;
        return builder;
      },
      insert(data: any) {
        op = 'insert';
        payload = data;
        return builder;
      },
      update(data: any) {
        op = 'update';
        payload = data;
        return builder;
      },
      upsert(data: any, opts?: { onConflict?: string }) {
        op = 'upsert';
        payload = data;
        if (opts?.onConflict) upsertConflict = opts.onConflict;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col: string, val: any) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      neq(col: string, val: any) {
        filters.push((r) => r[col] !== val);
        return builder;
      },
      ilike(col: string, pattern: string) {
        const needle = String(pattern || '').replace(/%/g, '').toLowerCase();
        filters.push((r) => {
          const val = String(r[col] ?? '').toLowerCase();
          return pattern.includes('%') ? val.includes(needle) : val === needle;
        });
        return builder;
      },
      like(col: string, pattern: string) {
        const needle = String(pattern || '').replace(/%/g, '');
        filters.push((r) => {
          const val = String(r[col] ?? '');
          return pattern.includes('%') ? val.includes(needle) : val === needle;
        });
        return builder;
      },
      in(col: string, vals: any[]) {
        const set = new Set(Array.isArray(vals) ? vals : []);
        filters.push((r) => set.has(r[col]));
        return builder;
      },
      is(col: string, val: any) {
        filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return builder;
      },
      gt(col: string, val: any) {
        filters.push((r) => r[col] > val);
        return builder;
      },
      gte(col: string, val: any) {
        filters.push((r) => r[col] >= val);
        return builder;
      },
      lt(col: string, val: any) {
        filters.push((r) => r[col] < val);
        return builder;
      },
      lte(col: string, val: any) {
        filters.push((r) => r[col] <= val);
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orders.push({ col, ascending: opts?.ascending !== false });
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      range(from: number, to: number) {
        rangeBounds = [from, to];
        return builder;
      },
      single() {
        singleMode = 'single';
        return builder;
      },
      maybeSingle() {
        singleMode = 'maybeSingle';
        return builder;
      },
      then(onFulfilled?: any, onRejected?: any) {
        return execute().then(onFulfilled, onRejected);
      },
    };

    return builder;
  };

  return {
    from: (table: string) => buildQuery(table),
    rpc: async () => ({ data: null, error: null }),
    storage: {
      from: () => ({
        upload: async () => ({ data: null, error: { message: 'Supabase storage not configured' } }),
        getPublicUrl: () => ({ data: { publicUrl: '' } }),
      }),
    },
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
    },
  };
}

let warnedOffline = false;
function warnOfflineOnce(reason: string) {
  if (warnedOffline) return;
  warnedOffline = true;
  console.warn(`[Gullycast] Supabase unreachable (${reason}) — falling back to empty responses`);
}

function isNetworkError(err: any): boolean {
  const msg = String(err?.message || err?.details || err || '').toLowerCase();
  return (
    msg.includes('fetch failed') ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('etimedout') ||
    msg.includes('eai_again') ||
    msg.includes('socket hang up') ||
    msg.includes('failed to fetch')
  );
}

function wrapBuilder(builder: any, isSingle = false): any {
  return new Proxy(builder, {
    get(target, prop) {
      if (prop === 'then') {
        return (onFulfilled?: any, onRejected?: any) =>
          target.then(
            (res: any) => {
              if (res?.error && isNetworkError(res.error)) {
                warnOfflineOnce(res.error.message || 'network error');
                const fallback = { data: isSingle ? null : [], error: null, count: 0, _networkFallback: true };
                return onFulfilled ? onFulfilled(fallback) : fallback;
              }
              return onFulfilled ? onFulfilled(res) : res;
            },
            (err: any) => {
              if (isNetworkError(err)) {
                warnOfflineOnce(err?.message || 'network error');
                const fallback = { data: isSingle ? null : [], error: null, count: 0, _networkFallback: true };
                return onFulfilled ? onFulfilled(fallback) : fallback;
              }
              if (onRejected) return onRejected(err);
              throw err;
            }
          );
      }
      const value = Reflect.get(target, prop, target);
      if (typeof value === 'function') {
        return (...args: any[]) => {
          const next = value.apply(target, args);
          if (next && typeof next === 'object' && typeof next.then === 'function') {
            return wrapBuilder(next, isSingle || prop === 'single' || prop === 'maybeSingle');
          }
          return next;
        };
      }
      return value;
    },
  });
}

function createSafeSupabase(): SupabaseClient {
  if (isLocalSupabaseFallback) {
    return createLocalSupabaseFallback();
  }
  try {
    const client = createClient(supabaseUrl!, supabaseKey!);
    return new Proxy(client, {
      get(target, prop) {
        if (prop === 'from') {
          return (table: string) => wrapBuilder(target.from(table), false);
        }
        if (prop === 'rpc') {
          return (...args: any[]) => wrapBuilder((target.rpc as any)(...args), false);
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }) as SupabaseClient;
  } catch {
    return createLocalSupabaseFallback();
  }
}

export const supabase: SupabaseClient = createSafeSupabase();
