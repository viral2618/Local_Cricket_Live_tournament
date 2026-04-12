import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MatchScore } from '@/hooks/useLiveScore';

const BALL_COLORS: Record<string, string> = { W: '#dc2626', '6': '#7c3aed', '4': '#2563eb', '0': '#475569' };

function BallChip({ ball }: { ball: string }) {
  return (
    <View style={[sc.ball, { backgroundColor: BALL_COLORS[ball] ?? '#166534' }]}>
      <Text style={sc.ballText}>{ball}</Text>
    </View>
  );
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={sc.statRow}>
      <Text style={sc.statLabel}>{label}</Text>
      <Text style={[sc.statValue, highlight && { color: '#22c55e' }]}>{value}</Text>
    </View>
  );
}

export default function ScoreCard({ score }: { score: MatchScore }) {
  return (
    <View style={sc.container}>

      {/* Main score block */}
      <View style={sc.scoreBlock}>
        <View style={sc.scoreLeft}>
          <Text style={sc.battingTeam}>{score.battingTeam}</Text>
          <Text style={sc.bigScore}>{score.runs}<Text style={sc.wickets}>/{score.wickets}</Text></Text>
          <Text style={sc.oversText}>{score.overs}/{score.totalOvers} overs • {score.matchType}</Text>
        </View>
        <View style={sc.scoreRight}>
          <Text style={sc.bowlingTeam}>{score.bowlingTeam}</Text>
          {score.target ? (
            <Text style={sc.target}>Target: {score.target}</Text>
          ) : null}
          <View style={sc.rateRow}>
            <View style={sc.ratePill}>
              <Text style={sc.rateLabel}>CRR</Text>
              <Text style={sc.rateValue}>{score.crr?.toFixed(2)}</Text>
            </View>
            {score.rrr > 0 && (
              <View style={[sc.ratePill, { backgroundColor: '#450a0a' }]}>
                <Text style={sc.rateLabel}>RRR</Text>
                <Text style={[sc.rateValue, { color: '#f87171' }]}>{score.rrr?.toFixed(2)}</Text>
              </View>
            )}
          </View>
        </View>
      </View>

      {/* Toss info */}
      {!!score.tossInfo && (
        <View style={sc.tossBar}>
          <Ionicons name="information-circle-outline" size={14} color="#64748b" />
          <Text style={sc.tossText}>{score.tossInfo}</Text>
        </View>
      )}

      {/* Last balls */}
      {score.lastBalls?.length > 0 && (
        <View style={sc.section}>
          <Text style={sc.sectionTitle}>This Over</Text>
          <View style={sc.ballsRow}>
            {score.lastBalls.map((b, i) => <BallChip key={i} ball={b} />)}
          </View>
        </View>
      )}

      {/* Batters */}
      <View style={sc.section}>
        <Text style={sc.sectionTitle}>Batting</Text>
        <View style={sc.tableBox}>
          <View style={[sc.tableRow, sc.tableHead]}>
            <Text style={[sc.col, sc.colWide, sc.headText]}>Batter</Text>
            <Text style={[sc.col, sc.headText]}>R</Text>
            <Text style={[sc.col, sc.headText]}>B</Text>
            <Text style={[sc.col, sc.headText]}>4s</Text>
            <Text style={[sc.col, sc.headText]}>6s</Text>
          </View>
          <View style={sc.tableRow}>
            <Text style={[sc.col, sc.colWide, sc.cellText]} numberOfLines={1}>{score.batter1Name} *</Text>
            <Text style={[sc.col, sc.cellBold]}>{score.batter1Runs}</Text>
            <Text style={[sc.col, sc.cellText]}>{score.batter1Balls}</Text>
            <Text style={[sc.col, sc.cellText]}>{score.batter1Fours}</Text>
            <Text style={[sc.col, sc.cellText]}>{score.batter1Sixes}</Text>
          </View>
          <View style={sc.tableRow}>
            <Text style={[sc.col, sc.colWide, sc.cellText]} numberOfLines={1}>{score.batter2Name}</Text>
            <Text style={[sc.col, sc.cellBold]}>{score.batter2Runs}</Text>
            <Text style={[sc.col, sc.cellText]}>{score.batter2Balls}</Text>
            <Text style={[sc.col, sc.cellText]}>{score.batter2Fours}</Text>
            <Text style={[sc.col, sc.cellText]}>{score.batter2Sixes}</Text>
          </View>
        </View>
      </View>

      {/* Bowler */}
      <View style={sc.section}>
        <Text style={sc.sectionTitle}>Bowling</Text>
        <View style={sc.tableBox}>
          <View style={[sc.tableRow, sc.tableHead]}>
            <Text style={[sc.col, sc.colWide, sc.headText]}>Bowler</Text>
            <Text style={[sc.col, sc.headText]}>O</Text>
            <Text style={[sc.col, sc.headText]}>R</Text>
            <Text style={[sc.col, sc.headText]}>W</Text>
          </View>
          <View style={sc.tableRow}>
            <Text style={[sc.col, sc.colWide, sc.cellText]} numberOfLines={1}>{score.bowlerName}</Text>
            <Text style={[sc.col, sc.cellText]}>{score.bowlerOvers}</Text>
            <Text style={[sc.col, sc.cellText]}>{score.bowlerRuns}</Text>
            <Text style={[sc.col, sc.cellBold]}>{score.bowlerWickets}</Text>
          </View>
        </View>
      </View>

      {/* Stats row */}
      <View style={sc.section}>
        <Text style={sc.sectionTitle}>Match Info</Text>
        <View style={sc.statsGrid}>
          <Row label="Partnership" value={`${score.partnership}(${score.partnershipBalls})`} highlight />
          <Row label="Last 5 Overs" value={`${score.last5OversRuns} runs`} />
          {!!score.lastWicket && <Row label="Last Wicket" value={score.lastWicket} />}
        </View>
      </View>

    </View>
  );
}

const sc = StyleSheet.create({
  container: { margin: 12, gap: 10 },
  scoreBlock: { backgroundColor: '#1e293b', borderRadius: 16, padding: 16, flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderColor: '#334155' },
  scoreLeft: { flex: 1 },
  scoreRight: { alignItems: 'flex-end', gap: 6 },
  battingTeam: { color: '#94a3b8', fontSize: 13, marginBottom: 4 },
  bigScore: { color: '#f8fafc', fontSize: 48, fontWeight: '900', lineHeight: 52 },
  wickets: { color: '#94a3b8', fontSize: 32, fontWeight: '600' },
  oversText: { color: '#64748b', fontSize: 12, marginTop: 4 },
  bowlingTeam: { color: '#94a3b8', fontSize: 13 },
  target: { color: '#f59e0b', fontSize: 14, fontWeight: '700' },
  rateRow: { flexDirection: 'row', gap: 6 },
  ratePill: { backgroundColor: '#052e16', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, alignItems: 'center' },
  rateLabel: { color: '#4ade80', fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  rateValue: { color: '#22c55e', fontSize: 14, fontWeight: '800' },
  tossBar: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#1e293b', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  tossText: { color: '#94a3b8', fontSize: 12 },
  section: { backgroundColor: '#1e293b', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#334155' },
  sectionTitle: { color: '#64748b', fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 10 },
  ballsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  ball: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  ballText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  tableBox: { borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: '#334155' },
  tableRow: { flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#1e293b' },
  tableHead: { backgroundColor: '#0f172a' },
  col: { flex: 1, textAlign: 'center' },
  colWide: { flex: 3, textAlign: 'left' },
  headText: { color: '#475569', fontSize: 11, fontWeight: '700' },
  cellText: { color: '#94a3b8', fontSize: 13 },
  cellBold: { color: '#f8fafc', fontSize: 13, fontWeight: '800', textAlign: 'center' },
  statsGrid: { gap: 8 },
  statRow: { flexDirection: 'row', justifyContent: 'space-between' },
  statLabel: { color: '#64748b', fontSize: 13 },
  statValue: { color: '#f8fafc', fontSize: 13, fontWeight: '700' },
});
