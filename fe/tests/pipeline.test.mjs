import test from 'node:test';
import assert from 'node:assert/strict';
import { renderProfile, slug, summarizePkb, summarizeScript, parseAssets, videoOptions, isActiveJob, voiceLabel, voiceSampleUrl, projectStatus, projectTitle, hostOf, templateOfProfile, reviseInfo, REVISE_SUGGESTIONS, MAX_INSTRUCTION } from '../src/features/pipeline/model.ts';

test('summarizePkb reads PKB v0.3 fields and tolerates missing ones', () => {
  const summary = summarizePkb({ identity: { name: 'PDFCraft', tagline: 'Công cụ PDF', description: 'd' }, usp: [{ text: 'Chạy trên trình duyệt' }, { nope: 1 }], features: [{ name: 'Gộp PDF' }] });
  assert.deepEqual(summary, { name: 'PDFCraft', tagline: 'Công cụ PDF', description: 'd', usp: ['Chạy trên trình duyệt'], features: ['Gộp PDF'] });
  assert.deepEqual(summarizePkb(null), { name: '', tagline: '', description: '', usp: [], features: [] });
});

test('summarizePkb reads fields that carry their source ({ value, origin, evidence })', () => {
  const sourced = (value) => ({ value, origin: 'crawled', evidence: 'e', source_id: 'src_01' });
  const summary = summarizePkb({ identity: { name: sourced('PDFCraft'), tagline: sourced('Free PDF'), description: sourced('d') }, usp: [{ text: sourced('67+ tools') }], features: [{ name: sourced('Merge') }, { name: 'Split' }] });
  assert.deepEqual(summary, { name: 'PDFCraft', tagline: 'Free PDF', description: 'd', usp: ['67+ tools'], features: ['Merge', 'Split'] });
});

test('summarizeScript flattens scene narration', () => {
  const summary = summarizeScript({ estimated_duration_s: 35, concept: { title: 'T' }, hook: { text: 'H' }, cta: { text: 'C' },
    scenes: [{ scene_id: 's01', role: 'hook', narration_segments: [{ segment_id: 's01-u01', text: 'a' }, { segment_id: 's01-u02', text: 'b' }] }] });
  assert.equal(summary.durationS, 35);
  assert.deepEqual(summary.scenes, [{ id: 's01', role: 'hook', narration: 'a b' }]);
  assert.equal(summarizeScript(undefined).scenes.length, 0);
});

test('reviseInfo reads the instruction a revision was made from', () => {
  assert.deepEqual(reviseInfo({ revise: { instruction: 'Bỏ tiếng Anh', from_revision: 2 } }), { instruction: 'Bỏ tiếng Anh', from: 2 });
  assert.deepEqual(reviseInfo({ revise: { instruction: 'x' } }), { instruction: 'x', from: null });
  for (const empty of [null, undefined, {}, { revise: {} }, { revise: { instruction: '' } }, 'x']) assert.equal(reviseInfo(empty), null);
  assert.ok(REVISE_SUGGESTIONS.every(item => item.length <= MAX_INSTRUCTION));
});

test('parseAssets and videoOptions validate worker inputs', () => {
  assert.deepEqual(parseAssets(' '), []);
  assert.deepEqual(parseAssets('[{"asset_id":"a"}]'), [{ asset_id: 'a' }]);
  assert.throws(() => parseAssets('{'), /JSON/);
  assert.throws(() => parseAssets('{"a":1}'), /mảng/);
  assert.deepEqual(videoOptions({ assetsPath: ' D:/a.json ', mode: 'preview', ratios: ['16:9'] }), { assets_path: 'D:/a.json', mode: 'preview', ratios: ['16:9'] });
  // assets_path bỏ trống thì không gửi, worker dùng WORKER_ASSETS_PATH
  assert.deepEqual(videoOptions({ assetsPath: ' ', mode: 'final', ratios: ['16:9'] }), { mode: 'final', ratios: ['16:9'] });
  assert.throws(() => videoOptions({ assetsPath: 'x', mode: 'final', ratios: [] }), /tỉ lệ/);
  assert.equal(isActiveJob({ status: 'running' }), true);
  assert.equal(isActiveJob({ status: 'completed' }), false);
});

test('renderProfile is stable and distinguishes mode and ratios', () => {
  assert.equal(renderProfile('preview', ['9:16']), 'preview-9x16');
  assert.equal(renderProfile('final', ['9:16', '16:9']), 'final-16x9+9x16');
  assert.equal(renderProfile('final', ['16:9', '9:16']), renderProfile('final', ['9:16', '16:9']));
});

test('videoOptions adds template and voice only when chosen', () => {
  assert.deepEqual(videoOptions({ assetsPath: 'a', mode: 'preview', ratios: ['9:16'], template: 'pixel', voice: 'Mai Anh' }),
    { assets_path: 'a', mode: 'preview', ratios: ['9:16'], template: 'pixel', voice: 'Mai Anh' });
  assert.deepEqual(Object.keys(videoOptions({ assetsPath: 'a', mode: 'preview', ratios: ['9:16'], template: '' })), ['assets_path', 'mode', 'ratios']);
});

test('renderProfile keeps old shape and adds template + voice slug', () => {
  assert.equal(renderProfile('preview', ['9:16', '16:9']), 'preview-16x9+9x16');
  assert.equal(renderProfile('final', ['9:16'], { template: 'dem-nguoc', voice: 'Hải Đăng' }), 'final-9x16-dem-nguoc-hai-dang');
  assert.equal(renderProfile('final', ['9:16'], { voice: 'Thiền Tâm Đức' }), 'final-9x16-mac-dinh-thien-tam-duc');
  assert.equal(slug('Adam bựa'), 'adam-bua');
  assert.equal(voiceLabel({ id: 'Mai Anh', gender: 'female', region: 'Bắc', style: 'Tin tức' }), 'Mai Anh · Nữ · Bắc · Tin tức');
});

test('voiceSampleUrl maps voice id to ASCII static clip', () => {
  assert.equal(voiceSampleUrl('Hải Đăng'), '/voices/hai-dang.mp3');
  assert.equal(voiceSampleUrl('Adam bựa'), '/voices/adam-bua.mp3');
});

test('projectStatus derives the current step from data, not from local state', () => {
  const done = { status: 'completed' }, run = { status: 'running' }, bad = { status: 'failed' };
  assert.deepEqual(projectStatus({ videos: [] }), { step: 0, label: 'Chưa phân tích', tone: 'action' });
  assert.equal(projectStatus({ crawl: run, videos: [] }).tone, 'progress');
  assert.equal(projectStatus({ crawl: bad, videos: [] }).tone, 'error');
  assert.equal(projectStatus({ crawl: done, pkbStatus: 'draft', videos: [] }).label, 'Chờ xác nhận thông tin');
  // crawl lại khi đã có PKB: vẫn là bước 1 và đang chạy
  assert.equal(projectStatus({ crawl: run, pkbStatus: 'approved', scriptStatus: 'approved', videos: [done] }).step, 3);
  assert.equal(projectStatus({ crawl: run, pkbStatus: 'draft', videos: [] }).step, 0);
  assert.deepEqual(projectStatus({ pkbStatus: 'approved', videos: [] }), { step: 1, label: 'Cần tạo kịch bản', tone: 'action' });
  assert.equal(projectStatus({ pkbStatus: 'approved', scriptStatus: 'in_review', videos: [] }).label, 'Chờ xác nhận kịch bản');
  assert.equal(projectStatus({ pkbStatus: 'approved', scriptStatus: 'approved', videos: [] }).step, 2);
  assert.equal(projectStatus({ pkbStatus: 'approved', scriptStatus: 'approved', videos: [run] }).tone, 'progress');
  assert.deepEqual(projectStatus({ pkbStatus: 'approved', scriptStatus: 'approved', videos: [bad, done] }), { step: 3, label: 'Đã có video', tone: 'done' });
  assert.equal(projectStatus({ pkbStatus: 'approved', scriptStatus: 'approved', videos: [bad] }).tone, 'error');
});

test('project title falls back from PKB name to product name to host', () => {
  assert.equal(projectTitle({ name: 'Tên', website_url: 'https://www.a.com/x' }, 'PDFCraft'), 'PDFCraft');
  assert.equal(projectTitle({ name: 'Tên', website_url: 'https://www.a.com/x' }), 'Tên');
  assert.equal(projectTitle({ name: null, website_url: 'https://www.a.com/x' }), 'a.com');
  assert.equal(hostOf('không phải url'), 'không phải url');
});

test('templateOfProfile recovers the template id from render_profile', () => {
  const profile = renderProfile('preview', ['9:16'], { template: 'nhip-nhanh', voice: 'Hải Đăng' });
  assert.equal(templateOfProfile(profile), 'nhip-nhanh');
  assert.equal(templateOfProfile(renderProfile('final', ['16:9', '9:16'], { template: 'neon' })), 'neon');
  assert.equal(templateOfProfile(renderProfile('preview', ['9:16'])), null);
  assert.equal(templateOfProfile(null), null);
});
