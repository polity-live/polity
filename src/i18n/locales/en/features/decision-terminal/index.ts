export const decisionTerminalTranslations = {
  title: 'Decision Terminal',
  moveWidget: 'Move {{title}}',
  panels: {
    globalDecisionTimeline: 'All global votes and elections',
    activeVotes: 'Active votes',
    activeElections: 'Active elections',
    futureElections: 'Future elections',
    futureVotes: 'Future votes',
    pastElections: 'Past elections',
    pastVotes: 'Past votes',
  },
  filters: {
    onlyMyEventRoles: 'My event roles',
  },
  empty: {
    noMatchingDecisions: 'No matching decisions',
  },
  status: {
    estimatedEnd: 'Estimated end in',
    noDeadline: 'No fixed deadline',
    future: 'Upcoming',
    resultsLoading: 'Loading results',
    resultsUnavailable: 'Results unavailable',
  },
} as const;
