import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MatchScore } from '@/hooks/useLiveScore';

const BALL_COLORS: Record<string, string> = { W: '#b23a27', '6': '#7a4e8c', '4': '#4a6a85', '0': '#6e6354' };

function BallChip({ ball }: { ball: string }) {
  return (
    <View style={[sc.ball, { backgroundColor: BALL_COLORS[ball] ?? '#2f5238' }]}>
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
          <View style={[sc.ratePill, { backgroundColor: '#371a1a' }]}>
            <Text style={sc.rateLabel}>RRR</Text>
            <Text style={[sc.rateValue, { color: '#e07575' }]}>{score.rrr?.toFixed(2)}</Text>
          </View>
        )}
        {score.target ? (
          <View style={[sc.ratePill, { backgroundColor: '#26231a' }]}>
            <Text style={sc.rateLabel}>Target</Text>
            <Text style={[sc.rateValue, { color: '#d9a441' }]}>{score.target}</Text>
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
    backgroundColor: '#1f1b18',
  },
  teamName: { color: '#f3ece0', fontSize: 15, fontWeight: '800' },
  colHead: { color: '#8b8073', fontSize: 12, fontWeight: '700', width: 28, textAlign: 'center' },
  playerRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#3a332d',
    backgroundColor: '#1f1b18',
  },
  playerName: { color: '#f3ece0', fontSize: 14, fontWeight: '600' },
  statBold: { color: '#f3ece0', fontSize: 14, fontWeight: '800', width: 28, textAlign: 'center' },
  statNorm: { color: '#b8ac9c', fontSize: 13, width: 28, textAlign: 'center' },
  overSection: { backgroundColor: '#3a332d', borderRadius: 12, padding: 14, marginTop: 12, gap: 8 },
  overLabel: { color: '#8b8073', fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  ballsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  ball: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  ballText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  rateRow: { flexDirection: 'row', gap: 8, marginTop: 12, paddingHorizontal: 4 },
  ratePill: { backgroundColor: '#1c2a1f', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center', gap: 2 },
  rateLabel: { color: '#7fbe8c', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  rateValue: { color: '#4f8a5b', fontSize: 16, fontWeight: '800' },
});
