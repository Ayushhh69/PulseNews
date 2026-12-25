/**
 * Listen slice - what is being read aloud, for the UI: the queue, the
 * position in it, and whether it is playing or paused.
 * NOT persisted: speech does not survive a restart, and the app never
 * starts speaking on its own.
 *
 * The state is a mirror of the ListenController (src/services/listen),
 * which owns playback; src/store/index.ts copies every change into here.
 */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { ListenSnapshot } from '../../services/listen/ListenController';

export type ListenState = ListenSnapshot;

const initialState: ListenState = {
  status: 'idle',
  queue: [],
  index: 0,
  failed: false,
};

const listenSlice = createSlice({
  name: 'listen',
  initialState,
  reducers: {
    listenChanged(_state, action: PayloadAction<ListenSnapshot>) {
      return action.payload;
    },
  },
});

export const { listenChanged } = listenSlice.actions;

type WithListen = { listen: ListenState };

export const selectListen = (state: WithListen): ListenState => state.listen;

/** The article being read (or paused on), or null */
export const selectListenCurrent = (state: WithListen) =>
  state.listen.status === 'idle'
    ? null
    : state.listen.queue[state.listen.index] ?? null;

/** Whether this article is the one being read or paused on */
export const selectIsListeningTo = (state: WithListen, id: string): boolean =>
  selectListenCurrent(state)?.id === id;

export default listenSlice.reducer;
