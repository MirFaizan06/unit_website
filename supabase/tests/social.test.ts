import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, demoSql, queryAs, seedSql } from './database';

let db: PGlite;
let admin: string;
let asha: string;
let bilal: string;
let hidden: string;
let material: string;
let taken = 0;

async function person(name: string, type = 'student', isPublic = true) {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users default values returning id`,
  );
  const id = rows[0]!.id;
  await db.query(
    `update profiles set account_type = $2, display_name = $3, is_public = $4 where id = $1`,
    [id, type, name, isPublic],
  );
  return id;
}
async function call<T = unknown>(user: string | null, fn: string, ...args: unknown[]) {
  const list = args.map((_, index) => `$${index + 1}`).join(', ');
  return (await queryAs<T>(db, user, `select * from ${fn}(${list})`, args)).rows;
}
const value = async <T>(user: string, fn: string, ...args: unknown[]) =>
  (await call<Record<string, T>>(user, fn, ...args))[0]![fn] as T;
const names = async (user: string, fn: string, arg: string) =>
  (await value<{ display_name: string }[]>(user, fn, arg)).map((row) => row.display_name);
const counts = async () =>
  (
    await db.query<{ like_count: number; share_count: number }>(
      `select like_count::int, share_count::int from materials where id = $1`,
      [material],
    )
  ).rows[0]!;
type Notification = {
  type: string;
  actor_name: string | null;
  badge_code: string | null;
  material_slug: string | null;
  unread: boolean;
  text_en: string | null;
  created_at: Date;
};
const inbox = (user: string) => call<Notification>(user, 'my_notifications');
/** Copies a demo row, so each test has its own uploads. */
async function uploads(user: string, number: number, status = 'pending_review') {
  const { rows } = await db.query<{ id: string }>(
    `insert into materials (slug, title, material_type, university_id, subject_id, semester,
       provenance_status, uploader_id, uploader_display, object_key, mime_type, file_size_bytes,
       status, published_at)
     select 'copy-' || ($2::int + n), 'Copy', 'notes', university_id, subject_id, semester,
       'unverified', $1, 'Someone', 'copy/' || ($2::int + n), mime_type, 1000, $4,
       case when $4 = 'published' then now() end
     from materials, generate_series(1, $3::int) n where slug = 'demo-1' returning id`,
    [user, taken, number, status],
  );
  taken += number;
  return rows.map((row) => row.id);
}

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  await db.exec(demoSql());
}, 60_000);

beforeEach(async () => {
  admin = await person('Admin', 'admin');
  asha = await person('Asha');
  bilal = await person('Bilal', 'teacher');
  hidden = await person('Hidden', 'student', false);
  [material] = (await uploads(bilal, 1, 'published')) as [string];
});

describe('profiles', () => {
  it('are private unless the person chose otherwise', async () => {
    expect(await value(asha, 'person_profile', hidden)).toBeNull();
    expect(await names(asha, 'find_people', 'hidd')).toEqual([]);
    expect(await value(hidden, 'person_profile', hidden)).toMatchObject({ is_public: false });
    const shown = await value<Record<string, unknown>>(asha, 'person_profile', bilal);
    expect(Object.keys(shown).sort()).toEqual([
      'account_type',
      'badges',
      'bio',
      'display_name',
      'followers',
      'following',
      'following_count',
      'id',
      'is_public',
      'is_verified',
      'published',
      'university_name',
    ]);
  });

  it('cannot be read around the functions, not even public ones', async () => {
    const direct = await queryAs(db, asha, `select id from profiles where id = $1`, [bilal]);
    expect(direct.rows).toEqual([]);
    await expect(queryAs(db, null, `select id from profiles`)).rejects.toThrow(/permission denied/);
  });

  it('never tie team material to an admin', async () => {
    const [id] = await uploads(admin, 1, 'published');
    const { rows } = await db.query<{ slug: string }>(`select slug from materials where id = $1`, [
      id,
    ]);
    const shown = await value<{ uploader_id: string | null }>(
      asha,
      'material_by_slug',
      rows[0]!.slug,
    );
    expect(shown.uploader_id).toBeNull();
    expect(await call(asha, 'people_materials', admin)).toEqual([]);
    expect(await value(asha, 'person_profile', admin)).toMatchObject({ published: 0 });
  });
});

describe('following', () => {
  it('works once, and never for oneself or a private person', async () => {
    await call(asha, 'set_following', bilal, true);
    await call(asha, 'set_following', bilal, true);
    expect(await names(asha, 'my_people', 'following')).toEqual(['Bilal']);
    expect(await names(bilal, 'my_people', 'followers')).toEqual(['Asha']);
    expect(await value(asha, 'person_profile', bilal)).toMatchObject({
      followers: 1,
      following: true,
    });
    for (const target of [asha, hidden]) {
      await expect(call(asha, 'set_following', target, true)).rejects.toThrow('PERSON_UNAVAILABLE');
    }
  });

  it('brings their material, also into the feed with its reason', async () => {
    expect(await call(asha, 'people_materials')).toEqual([]);
    await call(asha, 'set_following', bilal, true);
    expect(await call(asha, 'people_materials')).toEqual([
      expect.objectContaining({ id: material }),
    ]);
    const feed = await call<{ id: string; reasons: string[] }>(asha, 'my_feed');
    expect(feed.find((row) => row.id === material)?.reasons).toEqual(['following']);
  });
});

describe('blocking', () => {
  it('hides both people from each other and ends the following', async () => {
    await db.query(`update profiles set display_name = 'Only One' where id = $1`, [asha]);
    await call(asha, 'set_following', bilal, true);
    await call(bilal, 'share_material', material, [asha]);
    await call(asha, 'set_blocked', bilal, true);
    expect(await value(bilal, 'person_profile', asha)).toBeNull();
    expect(await names(bilal, 'find_people', 'only one')).toEqual([]);
    expect(await names(bilal, 'my_people', 'followers')).toEqual([]);
    expect(await inbox(asha)).toEqual([]);
    expect(await value(asha, 'check_in')).toBe(0);
    await expect(call(bilal, 'share_material', material, [asha])).rejects.toThrow(
      'PERSON_UNAVAILABLE',
    );
    await expect(call(bilal, 'set_following', asha, true)).rejects.toThrow('PERSON_UNAVAILABLE');
    expect(await names(asha, 'my_people', 'blocked')).toEqual(['Bilal']);
    expect(await names(bilal, 'my_people', 'blocked')).toEqual([]);
    await call(asha, 'set_blocked', bilal, false);
    expect(await names(bilal, 'find_people', 'only one')).toEqual(['Only One']);
  });
});

describe('likes', () => {
  it('count each person once and follow the rows', async () => {
    await call(asha, 'set_liked', material, true);
    expect(await value(asha, 'set_liked', material, true)).toMatchObject({
      liked: true,
      like_count: 1,
    });
    await call(hidden, 'set_liked', material, true);
    expect((await counts()).like_count).toBe(2);
    await call(asha, 'set_liked', material, false);
    await call(asha, 'set_liked', material, false);
    expect((await counts()).like_count).toBe(1);
    await db.query(`delete from auth.users where id = $1`, [hidden]);
    expect((await counts()).like_count).toBe(0);
  });

  it('are refused on own and unpublished material', async () => {
    await expect(call(bilal, 'set_liked', material, true)).rejects.toThrow('MATERIAL_UNAVAILABLE');
    const [waiting] = await uploads(bilal, 1);
    await expect(call(asha, 'set_liked', waiting, true)).rejects.toThrow('MATERIAL_UNAVAILABLE');
  });
});

describe('sharing', () => {
  it('tells the recipient once, with no way to add text', async () => {
    expect(await value(asha, 'share_material', material, [bilal, bilal])).toBe(1);
    expect(await value(asha, 'share_material', material, [bilal])).toBe(0);
    expect((await counts()).share_count).toBe(1);
    const received = (await inbox(bilal)).filter((item) => item.type === 'material_shared');
    expect(received).toEqual([
      expect.objectContaining({ actor_name: 'Asha', unread: true, text_en: null }),
    ]);
    const { rows } = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_name in ('material_shares', 'notifications') and data_type = 'text'`,
    );
    expect(rows).toEqual([{ column_name: 'type' }]);
  });

  it('is limited, and only reaches people who can be found', async () => {
    await expect(call(asha, 'share_material', material, [bilal, hidden])).rejects.toThrow(
      'PERSON_UNAVAILABLE',
    );
    expect((await counts()).share_count).toBe(0);
    await expect(call(asha, 'share_material', material, [])).rejects.toThrow('DETAILS_INVALID');
    const others: string[] = [];
    for (let index = 0; index < 31; index += 1) others.push(await person(`Other ${index}`));
    for (const start of [0, 10, 20]) {
      await call(asha, 'share_material', material, others.slice(start, start + 10));
    }
    await expect(call(asha, 'share_material', material, others.slice(30))).rejects.toThrow(
      'RATE_LIMITED',
    );
  });
});

describe('notifications', () => {
  it('follow what admins decide, and can be read', async () => {
    const [good, bad] = await uploads(bilal, 2);
    await call(admin, 'review_material', good, 'approve');
    await call(admin, 'review_material', bad, 'reject', 'duplicate');
    await call(admin, 'review_material', good, 'hide', 'duplicate');
    const seen = await inbox(bilal);
    expect(seen.map((item) => item.type).sort()).toEqual([
      'badge_earned',
      'material_published',
      'material_rejected',
      'material_taken_down',
    ]);
    // Nothing links to material that is no longer there.
    expect(seen.every((item) => item.material_slug === null)).toBe(true);
    expect(await value(bilal, 'check_in')).toBe(4);
    await call(bilal, 'mark_notifications_read', seen[0]!.created_at);
    expect(await value(bilal, 'check_in')).toBe(0);
    expect(await inbox(asha)).toEqual([]);
  });

  it('tell students and teachers about their accounts', async () => {
    const teacher = await person('Teacher', 'teacher');
    await db.query(`insert into teacher_profiles (user_id) values ($1)`, [teacher]);
    await call(admin, 'admin_change_user', teacher, 'activate');
    await call(admin, 'admin_change_user', teacher, 'deactivate', 'Left');
    expect((await inbox(teacher)).map((item) => item.type)).toEqual([
      'teacher_deactivated',
      'teacher_activated',
    ]);
  });

  it('carry announcements to everyone, but not old ones to new members as unread', async () => {
    await call(admin, 'admin_announce', 'Exams have moved');
    expect(await value(asha, 'check_in')).toBe(1);
    const late = await person('Late');
    await db.query(`update profiles set created_at = clock_timestamp() where id = $1`, [late]);
    expect(await value(late, 'check_in')).toBe(0);
    const { rows } = await db.query<{ id: string }>(`select id from announcements`);
    await expect(call(asha, 'admin_withdraw_announcement', rows[0]!.id)).rejects.toThrow(
      'NOT_ALLOWED',
    );
    await call(admin, 'admin_withdraw_announcement', rows[0]!.id);
    expect(await inbox(asha)).toEqual([]);
  });
});

describe('badges', () => {
  const badges = async (user: string) =>
    (await value<{ badges: { code: string }[] }>(user, 'person_profile', user)).badges.map(
      (badge) => badge.code,
    );
  const approve = async (ids: string[]) => {
    for (const id of ids) await call(admin, 'review_material', id, 'approve');
  };

  it('come at the exact threshold, once, and only from published material', async () => {
    const ids = await uploads(asha, 26);
    expect(await badges(asha)).toEqual([]);
    await approve(ids.slice(0, 1));
    expect(await badges(asha)).toEqual(['first_contribution']);
    await call(admin, 'review_material', ids[25], 'reject', 'duplicate');
    await approve(ids.slice(1, 24));
    expect(await badges(asha)).toEqual(['first_contribution']);
    await approve(ids.slice(24, 25));
    expect(await badges(asha)).toEqual(['first_contribution', 'helpful_contributor']);
    const earned = (await inbox(asha)).filter((item) => item.type === 'badge_earned');
    expect(earned).toHaveLength(2);
  });

  it('do not give the trusted badge soon after material was taken down', async () => {
    await db.query(`update badge_definitions set threshold = 3 where code = 'trusted_contributor'`);
    const ids = await uploads(asha, 4);
    await approve(ids.slice(0, 1));
    await call(admin, 'review_material', ids[0], 'remove', 'duplicate');
    await approve(ids.slice(1));
    expect(await badges(asha)).not.toContain('trusted_contributor');
    await db.query(
      `update badge_definitions set threshold = 50 where code = 'trusted_contributor'`,
    );
  });

  it('count days, not visits', async () => {
    await db.query(
      `insert into user_active_days select $1, date '2026-01-01' + n from generate_series(1, 98) n`,
      [asha],
    );
    for (let visit = 0; visit < 3; visit += 1) await call(asha, 'check_in');
    expect(await badges(asha)).toEqual([]);
    await db.query(`insert into user_active_days values ($1, date '2025-01-01')`, [asha]);
    await db.query(
      `delete from user_active_days
       where user_id = $1 and day = (now() at time zone 'Asia/Kolkata')::date`,
      [asha],
    );
    await call(asha, 'check_in');
    expect(await badges(asha)).toEqual(['dedicated_learner']);
  });

  it('cannot be written or tuned by members', async () => {
    await expect(call(asha, 'admin_save_badge', 'first_contribution', 1, true)).rejects.toThrow(
      'NOT_ALLOWED',
    );
    await expect(call(admin, 'admin_save_badge', 'first_contribution', 0, true)).rejects.toThrow(
      'DETAILS_INVALID',
    );
    await expect(call(asha, 'private.award_badges', asha)).rejects.toThrow(/permission denied/);
  });
});

it('is closed to visitors and suspended accounts, with no way into the tables', async () => {
  await db.query(`update profiles set account_status = 'suspended' where id = $1`, [asha]);
  for (const [fn, ...args] of [
    ['find_people', 'bi'],
    ['my_people', 'following'],
    ['person_profile', bilal],
    ['people_materials', bilal],
    ['set_following', bilal, true],
    ['set_liked', material, true],
    ['share_material', material, [bilal]],
    ['check_in'],
    ['my_notifications'],
  ] as [string, ...unknown[]][]) {
    await expect(call(asha, fn, ...args), fn).rejects.toThrow('NOT_ALLOWED');
    await expect(call(null, fn, ...args), fn).rejects.toThrow(/permission denied/);
  }
  for (const table of [
    'follows',
    'blocks',
    'material_likes',
    'material_shares',
    'notifications',
    'announcements',
    'announcement_reads',
    'badge_definitions',
    'user_badges',
    'user_active_days',
  ]) {
    await expect(queryAs(db, admin, `select * from ${table}`), table).rejects.toThrow(
      /permission denied/,
    );
  }
});
