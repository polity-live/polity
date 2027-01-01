/* @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { StatementSurvey } from '../StatementSurvey';
import { StatementSurveyView } from '../StatementSurveyView';

afterEach(() => {
  cleanup();
  useLanguageStore.getState().setLanguage('en');
});

const options = [
  { optionId: 'option-1', label: 'Approve', percent: 60 },
  { optionId: 'option-2', label: 'Reject', percent: 40 },
];

describe('StatementSurveyView action contracts', () => {
  it('uses the singular and plural survey counts in English and German', () => {
    const survey = (voteCount: number) => ({
      id: 'survey',
      question: 'Decision',
      ends_at: Date.now() + 60_000,
      options: [
        {
          id: 'option',
          label: 'Approve',
          vote_count: voteCount,
          position: 0,
          votes: Array.from({ length: voteCount }, (_, index) => ({
            id: `vote-${index}`,
            option_id: 'option',
            user_id: `voter-${index}`,
          })),
        },
      ],
    });
    const view = render(<StatementSurvey survey={survey(1)} />);
    expect(screen.getByText('1 vote')).toBeTruthy();
    act(() => useLanguageStore.getState().setLanguage('de'));
    expect(screen.getByText('1 Stimme')).toBeTruthy();
    view.rerender(<StatementSurvey survey={survey(2)} />);
    expect(screen.getByText('2 Stimmen')).toBeTruthy();
    act(() => useLanguageStore.getState().setLanguage('en'));
    expect(screen.getByText('2 votes')).toBeTruthy();
  });

  it('votes, changes, and retracts a survey vote through keyboard-accessible actions', () => {
    const onVote = vi.fn();
    const onRetract = vi.fn();
    const props = {
      isExpired: false,
      onRetract,
      onVote,
      options,
      question: 'Decision',
      retractLabel: 'Retract vote',
      timeLabel: '1 hour left',
      totalVotesLabel: '10 votes',
    };
    const view = render(<StatementSurveyView {...props} />);

    const initialVote = screen.getByRole('button', { name: 'Approve' });
    expect(initialVote.dataset.actionId).toBe('statements.survey.option.vote');
    initialVote.focus();
    expect(document.activeElement).toBe(initialVote);
    fireEvent.click(initialVote);
    expect(onVote).toHaveBeenCalledWith('option-1');

    view.rerender(
      <StatementSurveyView {...props} userVote={{ id: 'vote-1', option_id: 'option-1' }} />
    );

    const changeVote = screen.getByRole('button', { name: /Reject40%/ });
    expect(changeVote.dataset.actionId).toBe('statements.survey.option.change');
    changeVote.focus();
    fireEvent.keyDown(changeVote, { key: 'Enter' });
    fireEvent.click(changeVote);
    expect(onVote).toHaveBeenLastCalledWith('option-2', 'vote-1');

    const retractVote = screen.getByRole('button', { name: 'Retract vote' });
    expect(retractVote.dataset.actionId).toBe('statements.survey.vote.retract');
    fireEvent.click(retractVote);
    expect(onRetract).toHaveBeenCalledWith('vote-1');
  });

  it('disables survey actions while a vote is being saved', () => {
    const onVote = vi.fn();
    const onRetract = vi.fn();
    const props = {
      isExpired: false,
      isVotePending: true,
      onRetract,
      onVote,
      options,
      question: 'Decision',
      retractLabel: 'Retract vote',
      timeLabel: '1 hour left',
      totalVotesLabel: '10 votes',
    };
    const view = render(<StatementSurveyView {...props} />);

    const initialVote = screen.getByRole('button', { name: 'Approve' });
    expect(initialVote).toHaveProperty('disabled', true);
    expect(initialVote.closest('[aria-busy="true"]')).not.toBeNull();
    fireEvent.click(initialVote);

    view.rerender(
      <StatementSurveyView {...props} userVote={{ id: 'vote-1', option_id: 'option-1' }} />
    );
    const changeVote = screen.getByRole('button', { name: /Reject40%/ });
    const retractVote = screen.getByRole('button', { name: 'Retract vote' });
    expect(changeVote).toHaveProperty('disabled', true);
    expect(retractVote).toHaveProperty('disabled', true);
    expect(retractVote.closest('[aria-busy="true"]')).not.toBeNull();
    fireEvent.click(changeVote);
    fireEvent.click(retractVote);
    expect(onVote).not.toHaveBeenCalled();
    expect(onRetract).not.toHaveBeenCalled();
  });

  it('does not expose change or retract actions after the survey expires', () => {
    render(
      <StatementSurveyView
        isExpired
        onRetract={vi.fn()}
        onVote={vi.fn()}
        options={options}
        question="Decision"
        retractLabel="Retract vote"
        timeLabel="Expired"
        totalVotesLabel="10 votes"
        userVote={{ id: 'vote-1', option_id: 'option-1' }}
      />
    );

    expect(document.querySelector('[data-action-id="statements.survey.option.change"]')).toBeNull();
    expect(document.querySelector('[data-action-id="statements.survey.vote.retract"]')).toBeNull();
  });
});
