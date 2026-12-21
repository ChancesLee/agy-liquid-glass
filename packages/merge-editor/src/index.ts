import { computeThreeWay } from './three-way.js';
import { mountThreePane } from './three-pane-view.js';

export interface MergeEditorGlobal {
  version: string;
  mountThreePane: typeof mountThreePane;
  computeThreeWay: typeof computeThreeWay;
}

declare global {
  // eslint-disable-next-line no-var
  var __aglgMergeEditor: MergeEditorGlobal | undefined;
}

globalThis.__aglgMergeEditor = {
  version: '1.0.0',
  mountThreePane,
  computeThreeWay
};
