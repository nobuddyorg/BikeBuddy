// The replay as a video, for "Take along". videoPicture.js draws it, videoMaking.js records it.
import { uniquePhotos } from '../lib/collectionView.js';
import { videoFileName } from '../lib/files.js';
import { formatPercent } from '../lib/format.js';
import { riddenParts } from '../lib/lookBack.js';
import { replayTimeline } from '../lib/replayTimeline.js';
import { videoSeconds } from '../lib/videoPlan.js';
import * as i18n from './i18n.js';
import * as dom from './lookBackDom.js';
import { lookBackToPassOn } from './lookBackToPassOn.js';
import { openMakeDialog } from './makeDialog.js';
import { contentOf, photoNames } from './takeAlongWords.js';
import { handOverFile, loadTitleFont } from './sharePicture.js';
import { recordVideo } from './videoMaking.js';
import { videoPicture } from './videoPicture.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */

const t = i18n.t;

const partsWithLine = (lookBack) => riddenParts(lookBack).filter(({ lines }) => lines.length > 0);

/** The cover until the first photo of the replay. */
const photosOf = ({ cover }, { spans }) =>
  uniquePhotos([
    ...(cover ? [cover] : []),
    ...spans.flatMap(({ stops }) => stops.map(({ photo }) => photo)),
  ]);

/** One after the other: a photo ready to be drawn takes megabytes. */
async function addPhotos(picture, files) {
  for (const { source, blob } of files) {
    try {
      picture.addPhoto(source, await createImageBitmap(blob));
    } catch (error) {
      console.warn(error); // nothing this browser can show
    }
  }
}

function filesOf({ name }, video) {
  const { type } = video;
  const file = new File([video], videoFileName({ name, type }), { type });
  const canShare = Boolean(navigator.canShare?.({ files: [file] }));
  return [
    { label: t(canShare ? 'share.share' : 'share.save'), handOver: () => handOverFile(file) },
  ];
}

/** @param {import('./makeDialog.js').Making} making @param {LookBack} lookBack */
async function makeVideo(making, lookBack) {
  const { format, signal, load, tellProgress } = making;
  const [{ lookBack: shown, problem }] = await Promise.all([
    lookBackToPassOn(lookBack, making),
    loadTitleFont(),
  ]);
  if (problem) return { problem: t(problem) };
  const parts = partsWithLine(shown);
  if (parts.length === 0) return { problem: t('share.nothingLeft') };

  const timeline = replayTimeline(parts);
  const { files, missing } = await load(photosOf(shown, timeline));
  const canvas = dom.makeCanvas;
  const drawing = { canvas, format, lookBack: shown, parts, timeline };
  const withPhotos = videoPicture({ ...drawing, hasPhotos: files.length > 0 });
  await addPhotos(withPhotos, files);
  const picture = withPhotos.hasPhotos()
    ? withPhotos
    : videoPicture({ ...drawing, hasPhotos: false });
  const video = await recordVideo({
    canvas,
    signal,
    draw: picture.draw,
    seconds: videoSeconds(timeline),
    onProgress(share) {
      const percent = formatPercent(share, i18n.intlLocale());
      tellProgress({ share, text: t('video.making', { percent }) });
    },
  });
  return {
    status: t('video.ready'),
    missing: photoNames(shown, missing),
    files: filesOf(lookBack, video),
  };
}

/** @param {LookBack} lookBack */
export function take(lookBack) {
  const { length: count } = photosOf(lookBack, replayTimeline(partsWithLine(lookBack)));
  openMakeDialog({
    title: t('takeAlong.video'),
    text: t('takeAlong.videoHint'),
    content: contentOf(lookBack, count),
    action: t('takeAlong.make'),
    isVideo: true,
    make: (making) => makeVideo(making, lookBack),
  });
}
