export const decisionTerminalTranslations = {
  title: 'Entscheidungsterminal',
  moveWidget: '{{title}} verschieben',
  panels: {
    globalDecisionTimeline: 'Alle globalen Abstimmungen und Wahlen',
    activeVotes: 'Aktive Abstimmungen',
    activeElections: 'Aktive Wahlen',
    futureElections: 'Zukünftige Wahlen',
    futureVotes: 'Zukünftige Abstimmungen',
    pastElections: 'Vergangene Wahlen',
    pastVotes: 'Vergangene Abstimmungen',
  },
  filters: {
    onlyMyEventRoles: 'Meine Event-Rollen',
  },
  empty: {
    noMatchingDecisions: 'Keine passenden Entscheidungen',
  },
  status: {
    estimatedEnd: 'Geplantes Ende in',
    noDeadline: 'Ohne feste Frist',
    future: 'Geplant',
    resultsLoading: 'Ergebnisse werden geladen',
    resultsUnavailable: 'Ergebnisse nicht verfügbar',
  },
} as const;
