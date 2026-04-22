import { View, Text, StyleSheet, ScrollView } from 'react-native';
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

export default function ScoreCard({ score }: { score: MatchScore }) {
  return (
    <View style={sc.container}>

      {/* Batting team score - screenshot style */}
      <View style={sc.teamHeader}>
        <Text style={sc.teamName}>{score.battingTeam}</Text>
        <View style={{ flexDirection: 'row', gap: 24 }}>
          <Text style={sc.colHead}>R</Text>
          <Text style={sc.colHead}>B</Text>
          <Text style={sc.colHead}>4S</Text>
          <Text style={sc.colHead}>6S</Text>
          <Text style={sc.colHead}>SR</Text>
        </View>
      </View>

      {/* Batter 1 */}
      <View style={sc.playerRow}>
        <View style={{ flex: 1 }}>
          <Text style={sc.playerName}>{score.batter1Name}*</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Text style={sc.statBold}>{score.batter1Runs}</Text>
          <Text style={sc.statNorm}>{score.batter1Balls}</Text>
          <Text style={sc.statNorm}>{score.batter1Fours}</Text>
          <Text style={sc.statNorm}>{score.batter1Sixes}</Text>
          <Text style={sc.statNorm}>
            {score.batter1Balls > 0 ? ((score.batter1Runs / score.batter1Balls) * 100).toFixed(0) : '0'}
          </Text>
        </View>
      </View>

      {/* Batter 2 */}
      <View style={[sc.playerRow, { borderBottomWidth: 0 }]}>
        <View style={{ flex: 1 }}>
          <Text style={sc.playerName}>{score.batter2Name}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Text style={sc.statBold}>{score.batter2Runs}</Text>
          <Text style={sc.statNorm}>{score.batter2Balls}</Text>
          <Text style={sc.statNorm}>{score.batter2Fours}</Text>
          <Text style={sc.statNorm}>{score.batter2Sixes}</Text>
          <Text style={sc.statNorm}>
            {score.batter2Balls > 0 ? ((score.batter2Runs / score.batter2Balls) * 100).toFixed(0) : '0'}
          </Text>
        </View>
      </View>

      {/* Bowling team header */}
      <View style={[sc.teamHeader, { marginTop: 16 }]}>
        <Text style={sc.teamName}>{score.bowlingTeam}</Text>
        <View style={{ flexDirection: 'row', gap: 24 }}>
          <Text style={sc.colHead}>O</Text>
          <Text style={sc.colHead}>M</Text>
          <Text style={sc.colHead}>R</Text>
          <Text style={sc.colHead}>W</Text>
          <Text style={sc.colHead}>EC</Text>
        </View>
      </View>

      {/* Bowler */}
      <View style={[sc.playerRow, { borderBottomWidth: 0 }]}>
        <View style={{ flex: 1 }}>
          <Text style={sc.playerName}>{score.bowlerName}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Text style={sc.statNorm}>{score.bowlerOvers}</Text>
          <Text style={sc.statNorm}>0</Text>
          <Text style={sc.statNorm}>{score.bowlerRuns}</Text>
          <Text style={sc.statBold}>{score.bowlerWickets}</Text>
          <Text style={sc.statNorm}>
            {score.bowlerOvers > 0 ? (score.bowlerRuns / score.bowlerOvers).toFixed(2) : '0.00'}
          </Text>
        </View>
      </View>

      {/* This over balls */}
      {score.lastBalls?.length > 0 && (
        <View style={sc.overSection}>
          <Text style={sc.overLabel}>This Over</Text>
          <View style={sc.ballsRow}>
            {score.lastBalls.map((b, i) => <BallChip key={i} ball={b} />)}
          </View>
        </View>
      )}

      {/* CRR / RRR */}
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
        {score.target ? (
          <View style={[sc.ratePill, { backgroundColor: '#1c1a08' }]}>
            <Text style={sc.rateLabel}>Target</Text>
            <Text style={[sc.rateValue, { color: '#f59e0b' }]}>{score.target}</Text>
          </View>
        ) : null}
      </View>

    </View>
  );
}

const sc = StyleSheet.create({
  container: { margin: 12, gap: 0 },
  teamHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: '#0f172a',
  },
  teamName: { color: '#f8fafc', fontSize: 15, fontWeight: '800' },
  colHead: { color: '#64748b', fontSize: 12, fontWeight: '700', width: 28, textAlign: 'center' },
  playerRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#1e293b',
    backgroundColor: '#0f172a',
  },
  playerName: { color: '#e2e8f0', fontSize: 14, fontWeight: '600' },
  statBold: { color: '#f8fafc', fontSize: 14, fontWeight: '800', width: 28, textAlign: 'center' },
  statNorm: { color: '#94a3b8', fontSize: 13, width: 28, textAlign: 'center' },
  overSection: { backgroundColor: '#1e293b', borderRadius: 12, padding: 14, marginTop: 12, gap: 8 },
  overLabel: { color: '#64748b', fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  ballsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  ball: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  ballText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  rateRow: { flexDirection: 'row', gap: 8, marginTop: 12, paddingHorizontal: 4 },
  ratePill: { backgroundColor: '#052e16', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center', gap: 2 },
  rateLabel: { color: '#4ade80', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  rateValue: { color: '#22c55e', fontSize: 16, fontWeight: '800' },
});
