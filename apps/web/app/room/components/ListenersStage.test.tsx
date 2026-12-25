import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ListenersStage } from './ListenersStage';
import { useStore, setRoomAdmin, transferHost, claimHost, kickMember, rpcErrorMessage, type Member } from '@/lib/realtime';

vi.mock('@/lib/realtime', async (orig) => ({
  ...(await orig<typeof import('@/lib/realtime')>()),
  setRoomAdmin: vi.fn().mockResolvedValue(undefined),
  transferHost: vi.fn().mockResolvedValue(undefined),
  claimHost: vi.fn().mockResolvedValue(undefined),
  kickMember: vi.fn().mockResolvedValue(undefined),
}));

// Every test starts from the store's initial state, so none passes on state
// (connected, clientId, members) left behind by an earlier test (#535).
const initialStore = useStore.getState();
beforeEach(() => {
  useStore.setState(initialStore, true);
});

const m = (clientId: string, name: string, platform?: Member['platform']): Member => ({
  clientId,
  name,
  ...(platform ? { platform } : {}),
});

describe('ListenersStage', () => {
  beforeEach(() => {
    useStore.getState().setMembers([]);
  });

  it('disambiguates two members sharing a name by sorted clientId', () => {
    useStore.getState().setMembers([m('b', 'Alice'), m('a', 'Alice')]);
    render(<ListenersStage roomId="r" running={false} />);

    expect(screen.getByTitle('Alice')).toBeInTheDocument();
    expect(screen.getByTitle('Alice (2)')).toBeInTheDocument();
  });

  it('shows the suffixed label as visible text and in the report aria-label', () => {
    useStore.getState().setMembers([m('b', 'Alice'), m('a', 'Alice')]);
    render(<ListenersStage roomId="r" running={false} />);

    expect(screen.getByText('Alice (2)', { selector: '.r4-ls__name-text' })).toBeInTheDocument();
    expect(screen.getByLabelText('Denunciar Alice (2)')).toBeInTheDocument();
  });

  it('renders nothing when nobody is connected', () => {
    const { container } = render(<ListenersStage roomId="r" running={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders a unique name with no suffix', () => {
    useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
    render(<ListenersStage roomId="r" running={false} />);

    expect(screen.getByTitle('Alice')).toBeInTheDocument();
    expect(screen.getByTitle('Bob')).toBeInTheDocument();
    expect(screen.queryByTitle(/\(2\)/)).not.toBeInTheDocument();
  });

  it('keeps suffixes stable when an unrelated member joins', () => {
    useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Alice')]);
    render(<ListenersStage roomId="r" running={false} />);
    expect(screen.getByTitle('Alice (2)')).toBeInTheDocument();

    act(() => useStore.getState().addMember(m('c', 'Carol')));
    expect(screen.getByTitle('Alice')).toBeInTheDocument();
    expect(screen.getByTitle('Alice (2)')).toBeInTheDocument();
    expect(screen.getByTitle('Carol')).toBeInTheDocument();
  });

  it('reverts to a bare name after the collision resolves', () => {
    useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Alice')]);
    render(<ListenersStage roomId="r" running={false} />);
    expect(screen.getByTitle('Alice (2)')).toBeInTheDocument();

    act(() => useStore.getState().removeMember('b'));
    expect(screen.getByTitle('Alice')).toBeInTheDocument();
    expect(screen.queryByTitle('Alice (2)')).not.toBeInTheDocument();
  });

  it('does not dedupe by name: two same-named members render two chips and count twice', () => {
    useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Alice')]);
    render(<ListenersStage roomId="r" running={false} />);

    expect(screen.getByText('2 ouvindo')).toBeInTheDocument();
  });

  it('"+N" overflow counts connections, not unique names', () => {
    // 8 connections, two of them the same name: 6 visible, +2 hidden.
    useStore.getState().setMembers([
      m('1', 'Alice'), m('2', 'Alice'), m('3', 'Bo'), m('4', 'Cy'),
      m('5', 'Di'), m('6', 'Ed'), m('7', 'Fi'), m('8', 'Gus'),
    ]);
    render(<ListenersStage roomId="r" running={false} />);

    expect(screen.getByText('+2')).toBeInTheDocument();
    expect(screen.getByText('8 ouvindo')).toBeInTheDocument();
    // Both Alices are inside the visible 6 — no dedupe collapsed them.
    expect(screen.getByTitle('Alice')).toBeInTheDocument();
    expect(screen.getByTitle('Alice (2)')).toBeInTheDocument();
  });

  it('renders the platform indicator from presence data, and none when unreported', () => {
    useStore.getState().setMembers([m('a', 'Alice', 'spotify'), m('b', 'Bob')]);
    render(<ListenersStage roomId="r" running={false} />);

    expect(screen.getByTitle('Spotify')).toHaveAttribute('data-svc', 'spotify');
    expect(screen.queryByTitle('YouTube')).not.toBeInTheDocument();
  });

  it('lets any member report another member, but not themselves (#259)', () => {
    useStore.setState({ clientId: 'a' });
    useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
    render(<ListenersStage roomId="r" running={false} />);

    expect(screen.getByLabelText('Denunciar Bob')).toBeInTheDocument();
    expect(screen.queryByLabelText('Denunciar Alice')).not.toBeInTheDocument();
  });

  it('labels each listener with the service and crowns the host', () => {
    useStore.getState().setMembers([
      { clientId: 'a', userId: 'u1', name: 'Bia', platform: 'spotify' },
      { clientId: 'b', userId: 'u2', name: 'Dani', platform: 'youtube' },
    ]);
    render(<ListenersStage roomId="r" running={false} hostUserId="u1" />);

    expect(screen.getByText('(Spotify)')).toBeInTheDocument();
    expect(screen.getByText('(YouTube)')).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'Anfitrião' })).toHaveLength(1);
  });

  it('says "em sintonia" only while playing with at least two listeners', () => {
    useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
    const { rerender } = render(<ListenersStage roomId="r" running={false} />);
    expect(screen.queryByText('em sintonia')).not.toBeInTheDocument();

    rerender(<ListenersStage roomId="r" running />);
    expect(screen.getByText('em sintonia')).toBeInTheDocument();

    act(() => useStore.getState().removeMember('b'));
    expect(screen.queryByText('em sintonia')).not.toBeInTheDocument();
  });

  it('only the host can remove a member, never themselves', () => {
    useStore.setState({ clientId: 'a' });
    useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
    const { rerender } = render(<ListenersStage roomId="r" running={false} />);
    expect(screen.queryByLabelText('Remover Bob da sala')).not.toBeInTheDocument();

    rerender(<ListenersStage roomId="r" running={false} canModerate />);
    expect(screen.getByLabelText('Remover Bob da sala')).toBeInTheDocument();
    expect(screen.queryByLabelText('Remover Alice da sala')).not.toBeInTheDocument();
  });

  it('puts "em sintonia" over this client\'s own avatar', () => {
    useStore.setState({ clientId: 'b' });
    useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
    render(<ListenersStage roomId="r" running />);
    const label = screen.getByText('em sintonia');
    expect(label.closest('.r4-ls__member')).toHaveTextContent('Bob');
  });

  it('hides report and remove controls in the read-only preview', () => {
    useStore.setState({ clientId: 'a' });
    useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
    render(<ListenersStage roomId="r" running={false} canModerate readOnly />);
    expect(screen.queryByLabelText('Denunciar Bob')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Remover Bob da sala')).not.toBeInTheDocument();
  });

  describe('the people in front of the stage', () => {
    const crowd = (n: number) => Array.from({ length: n }, (_, i) => m(`${i + 1}`, `P${i + 1}`));

    it('writes "Você" for you and keeps your name for a screen reader', () => {
      useStore.setState({ clientId: 'b' });
      useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
      const { container } = render(<ListenersStage roomId="r" running={false} />);

      const mine = container.querySelectorAll<HTMLElement>('[data-me]');
      expect(mine).toHaveLength(1);
      expect(within(mine[0]).getByText('Você')).toHaveAttribute('aria-hidden', 'true');
      expect(within(mine[0]).getByText('Bob (você)')).toHaveClass('sr-only');
      expect(screen.getByTitle('Alice')).toHaveTextContent('Alice');
    });

    it('marks you in the read-only preview too, where there is no report button to tell', () => {
      useStore.setState({ clientId: 'b' });
      useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
      const { container } = render(<ListenersStage roomId="r" running={false} readOnly />);
      expect(container.querySelector('[data-me]')).toHaveTextContent('Você');
    });

    it('draws the character each person picked, full body', () => {
      useStore.getState().setMembers([m('a', 'Alice')]);
      useStore.getState().setCharacterOverrides({ a: 5 });
      const { container } = render(<ListenersStage roomId="r" running={false} />);
      expect(container.querySelector('img.px-sprite')).toHaveAttribute('src', '/palco/characters/05-front.png');
    });

    it('stands a figure with the initial where the art does not load', () => {
      useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
      const { container } = render(<ListenersStage roomId="r" running />);
      // Bob has his arms up: the pose fails, then the plain front sprite fails.
      const sprite = () => container.querySelectorAll('.r4-ls__member')[1].querySelector('img.px-sprite');
      expect(sprite()).toHaveAttribute('src', expect.stringContaining('-up-front.png'));
      fireEvent.error(sprite()!);
      expect(sprite()).toHaveAttribute('src', expect.stringMatching(/\/\d\d-front\.png$/));
      fireEvent.error(sprite()!);
      expect(sprite()).toBeNull();
      expect(screen.getByTestId('sprite-fallback')).toHaveTextContent('B');
      expect(screen.getByTitle('Bob')).toBeInTheDocument();
    });

    it('"+N" opens the whole row, so the host reaches everyone, and closes it again', () => {
      useStore.setState({ clientId: '1' });
      useStore.getState().setMembers(crowd(14));
      render(<ListenersStage roomId="r" running={false} canModerate />);
      expect(screen.getAllByLabelText(/^Remover /)).toHaveLength(5);

      const more = screen.getByRole('button', { name: /^\+8/ });
      expect(more).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(more);
      expect(screen.getAllByLabelText(/^Remover /)).toHaveLength(13);
      expect(more).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(more);
      expect(screen.getAllByLabelText(/^Remover /)).toHaveLength(5);
    });

    it('keeps you among the ones drawn when you arrived after the row was full', () => {
      useStore.setState({ clientId: '9' });
      useStore.getState().setMembers(crowd(9));
      const { container } = render(<ListenersStage roomId="r" running={false} />);
      expect(container.querySelectorAll('.r4-ls__member')).toHaveLength(6);
      expect(container.querySelector('[data-me]')).toHaveTextContent('Você');
    });
  });

  describe('kick feedback (#390)', () => {
    beforeEach(() => {
      vi.mocked(kickMember).mockReset();
      useStore.setState({ clientId: 'a' });
      useStore.getState().setMembers([m('a', 'Alice'), { ...m('b', 'Bob'), clientIds: ['b', 'b2'] }]);
    });

    it('shows an alert to the host when every kick call fails', async () => {
      const err = new Error('only the host can do this');
      vi.mocked(kickMember).mockRejectedValue(err);
      render(<ListenersStage roomId="r" running={false} canModerate />);

      fireEvent.click(screen.getByLabelText('Remover Bob da sala'));

      expect(await screen.findByRole('alert')).toHaveTextContent(rpcErrorMessage(err, 'Não foi possível remover da sala.'));
      expect(kickMember).toHaveBeenCalledTimes(2);
    });

    it('stays quiet when one connection is kicked and a ghost one is not', async () => {
      vi.mocked(kickMember)
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('not in this room'));
      render(<ListenersStage roomId="r" running={false} canModerate />);

      fireEvent.click(screen.getByLabelText('Remover Bob da sala'));

      await waitFor(() => expect(kickMember).toHaveBeenCalledTimes(2));
      await act(async () => {});
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('role menu', () => {
    const withUsers = () => {
      useStore.setState({ clientId: 'a' });
      useStore.getState().setMembers([
        { ...m('a', 'Alice'), userId: 'ua' },
        { ...m('b', 'Bob'), userId: 'ub' },
        { ...m('c', 'Cris'), userId: 'uc' },
      ]);
    };

    it('uses the presence identity, not the stored anonymous id, for the owner button', async () => {
      withUsers(); // I am connection a, server identity ua
      const { rerender } = render(<ListenersStage roomId="r" running={false} ownerUserId="ua" hostUserId="ub" />);
      fireEvent.click(screen.getByRole('button', { name: 'Retomar anfitrião' }));
      await waitFor(() => expect(claimHost).toHaveBeenCalledWith('r'));
      rerender(<ListenersStage roomId="r" running={false} ownerUserId="ua" hostUserId="ua" />);
      expect(screen.queryByRole('button', { name: 'Retomar anfitrião' })).not.toBeInTheDocument();
      rerender(<ListenersStage roomId="r" running={false} ownerUserId="ub" hostUserId="uc" />);
      expect(screen.queryByRole('button', { name: 'Retomar anfitrião' })).not.toBeInTheDocument();
    });

    it('shows an admin chip next to admins only', () => {
      withUsers();
      render(<ListenersStage roomId="r" running={false} admins={['ub']} />);
      expect(screen.getAllByText('admin')).toHaveLength(1);
    });

    it('is hidden from non-moderators and from the owner target', () => {
      withUsers();
      const { rerender } = render(<ListenersStage roomId="r" running={false} admins={[]} />);
      expect(screen.queryByLabelText('Papéis de Bob')).not.toBeInTheDocument();
      rerender(<ListenersStage roomId="r" running={false} canModerate ownerUserId="ub" />);
      expect(screen.queryByLabelText('Papéis de Bob')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Remover Bob da sala')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Papéis de Cris')).toBeInTheDocument();
    });

    it('grants and revokes admin through the RPC', async () => {
      withUsers();
      const { rerender } = render(<ListenersStage roomId="r" running={false} canModerate admins={[]} />);
      fireEvent.click(screen.getByLabelText('Papéis de Bob'));
      fireEvent.click(screen.getByRole('button', { name: 'Tornar admin' }));
      await waitFor(() => expect(setRoomAdmin).toHaveBeenCalledWith('r', 'ub', true));

      rerender(<ListenersStage roomId="r" running={false} canModerate admins={['ub']} />);
      fireEvent.click(screen.getByLabelText('Papéis de Bob'));
      fireEvent.click(screen.getByRole('button', { name: 'Remover admin' }));
      await waitFor(() => expect(setRoomAdmin).toHaveBeenCalledWith('r', 'ub', false));
    });

    it('confirms by name before passing the host role', async () => {
      withUsers();
      render(<ListenersStage roomId="r" running={false} canModerate hostUserId="ua" />);
      fireEvent.click(screen.getByLabelText('Papéis de Cris'));
      fireEvent.click(screen.getByRole('button', { name: 'Passar anfitrião' }));
      expect(screen.getByRole('dialog')).toHaveTextContent('Passar o anfitrião para Cris?');
      expect(transferHost).not.toHaveBeenCalled();
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Passar anfitrião' }));
      await waitFor(() => expect(transferHost).toHaveBeenCalledWith('r', 'uc'));
    });
  });

  describe('ao vivo badge (screen share)', () => {
    afterEach(() => {
      delete window.__COJAM_ENV__;
      useStore.setState({ state: null, clientId: '' });
    });
    const live = (broadcasterId: string) => ({
      roomId: 'r',
      queue: [],
      radioEnabled: false,
      version: 1,
      screen: { broadcasterId, broadcasterName: 'Bob', startedAtMs: 1, viewerCount: 0, maxViewers: 5, locked: false },
    });

    it('marks the person sharing, and the badge asks the panel to watch', () => {
      window.__COJAM_ENV__ = { features: { screenShare: true, roomAuth: true } };
      useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
      useStore.setState({ clientId: 'a', state: live('b') as never });
      const asked = vi.fn();
      window.addEventListener('cojam:screen-watch', asked);
      try {
        render(<ListenersStage roomId="r" running={false} />);
        const badge = screen.getByRole('button', { name: 'Bob está ao vivo: ver a tela' });
        expect(screen.getAllByTestId('listener-live')).toHaveLength(1);
        fireEvent.click(badge);
        expect(asked).toHaveBeenCalledTimes(1);
      } finally {
        window.removeEventListener('cojam:screen-watch', asked);
      }
    });

    it('is a plain label on your own avatar, and absent while the feature is off', () => {
      window.__COJAM_ENV__ = { features: { screenShare: true, roomAuth: true } };
      useStore.getState().setMembers([m('a', 'Alice'), m('b', 'Bob')]);
      useStore.setState({ clientId: 'b', state: live('b') as never });
      const { unmount } = render(<ListenersStage roomId="r" running={false} />);
      expect(screen.getByTestId('listener-live').tagName).toBe('SPAN');
      unmount();

      window.__COJAM_ENV__ = { features: { screenShare: false, roomAuth: true } };
      render(<ListenersStage roomId="r" running={false} />);
      expect(screen.queryByTestId('listener-live')).toBeNull();
    });
  });
});
