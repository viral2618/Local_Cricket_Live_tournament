-- Reset & Seed: ONLY 6 Team Names & 70 Player Names (no jersey sizes)
-- Run the whole file in Supabase SQL Editor.

ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS captain TEXT DEFAULT '';
ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS squad JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.teams DROP COLUMN IF EXISTS roster_details;

DO $$
DECLARE
  has_players_table BOOLEAN;
  has_players_team_id BOOLEAN;
  team_rec RECORD;
  player_name TEXT;
  v_team_id UUID;
BEGIN
  -- Clear nullable FK references so deleting old teams & players succeeds cleanly
  IF to_regclass('public.deliveries') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'deliveries' AND column_name = 'batsman_id') THEN
      EXECUTE 'UPDATE public.deliveries SET batsman_id = NULL WHERE batsman_id IS NOT NULL';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'deliveries' AND column_name = 'bowler_id') THEN
      EXECUTE 'UPDATE public.deliveries SET bowler_id = NULL WHERE bowler_id IS NOT NULL';
    END IF;
  END IF;

  IF to_regclass('public.innings') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'innings' AND column_name = 'batting_team') THEN
      EXECUTE 'UPDATE public.innings SET batting_team = NULL WHERE batting_team IS NOT NULL';
    END IF;
  END IF;

  IF to_regclass('public.matches') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'matches' AND column_name = 'team_home') THEN
      EXECUTE 'UPDATE public.matches SET team_home = NULL WHERE team_home IS NOT NULL';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'matches' AND column_name = 'team_away') THEN
      EXECUTE 'UPDATE public.matches SET team_away = NULL WHERE team_away IS NOT NULL';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'matches' AND column_name = 'toss_winner') THEN
      EXECUTE 'UPDATE public.matches SET toss_winner = NULL WHERE toss_winner IS NOT NULL';
    END IF;
  END IF;

  SELECT to_regclass('public.players') IS NOT NULL INTO has_players_table;
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'players'
      AND column_name = 'team_id'
  ) INTO has_players_team_id;

  -- Remove all existing players & teams
  IF has_players_table THEN
    DELETE FROM public.players;
  END IF;
  DELETE FROM public.teams;

  -- Insert only the 6 teams and their player names
  FOR team_rec IN
    SELECT * FROM (VALUES
      (
        'Aai Gaondevi',
        'AAG',
        '["Pratik","Vikas","Sahil","Sarthak","Omkar","Siddhu","Gaurav","Shreyas","Mukesh","Bhargav","Kalpesh","Shekhar"]'::jsonb
      ),
      (
        'Regal Boys',
        'RBY',
        '["Ganesh","Chetan","Sachin","Atharva","Pratham","Mehul","Sumedh","Aniket","Vikas","Hitesh","Divesh"]'::jsonb
      ),
      (
        'Maratha Strikers',
        'MST',
        '["Yash","Abhishek","Harshad","Sachin","Yash","Brijesh","Nitin","Manoj","Manish","Bhavik","Anirudh"]'::jsonb
      ),
      (
        'J K Eleven',
        'JKE',
        '["Rugved","Uday","Chirag","Pratik","Mitin","Kailash","Nizam","Jeetu","Prashant","Piyush","Lalit","Gitesh","Ketan","Bhuran"]'::jsonb
      ),
      (
        'Siddhivinayak 11',
        'S11',
        '["Pratik","Sahhil","Tejas","Babu","Manish","Dharmesh","Yogesh","Sahil","Ghanu","Amit","Rinkesh"]'::jsonb
      ),
      (
        'The Mastermind',
        'TMM',
        '["Chirag","Patre","Suhas","Hritu","Bharat","Pinkesh","Dipen","Deepak","Anesh","Indulkar","Vishal"]'::jsonb
      )
    ) AS t(team_name, short_name, squad)
  LOOP
    INSERT INTO public.teams (name, short_name, captain, squad)
    VALUES (team_rec.team_name, team_rec.short_name, '', team_rec.squad)
    RETURNING id INTO v_team_id;

    IF has_players_team_id THEN
      FOR player_name IN
        SELECT jsonb_array_elements_text(team_rec.squad)
      LOOP
        INSERT INTO public.players (team_id, name)
        VALUES (v_team_id, player_name);
      END LOOP;
    END IF;
  END LOOP;
END $$;
