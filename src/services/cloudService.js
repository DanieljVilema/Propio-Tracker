import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../firebase';

function generateCodeFromUid(uid) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let code = '';
  let val = Math.abs(hash);
  for (let i = 0; i < 5; i++) {
    code += alphabet[val % alphabet.length];
    val = Math.floor(val / alphabet.length) ^ (uid.charCodeAt(i % uid.length) || 7);
  }
  return `PR-${code}`;
}

/**
 * Ensures the signed-in Google user has a profile doc, a unique Friend Code,
 * and optionally imports any legacy nickname dailyLogs once.
 */
export async function ensureUserProfile(user, legacyNickname = '') {
  if (!isFirebaseConfigured || !user) return null;

  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);
  const existing = snap.exists() ? snap.data() : null;

  const friendCode = existing?.friendCode || generateCodeFromUid(user.uid);
  const displayName =
    existing?.customName ||
    user.displayName ||
    (user.email ? user.email.split('@')[0] : 'Interpreter');

  const profilePayload = {
    uid: user.uid,
    displayName,
    email: user.email || '',
    photoURL: user.photoURL || '',
    friendCode,
    updatedAt: serverTimestamp(),
  };

  if (!existing) {
    profilePayload.createdAt = serverTimestamp();
  }

  await setDoc(userRef, profilePayload, { merge: true });

  // Index friend code -> user for 1-read lookup
  await setDoc(
    doc(db, 'friendCodes', friendCode),
    {
      uid: user.uid,
      displayName,
      photoURL: user.photoURL || '',
      friendCode,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  // Ensure userStats doc exists
  const statsRef = doc(db, 'userStats', user.uid);
  const statsSnap = await getDoc(statsRef);
  let statsData = statsSnap.exists() ? statsSnap.data() : { daily: {} };

  // One-time import of legacy nickname logs if user had data in previous app version
  const migratedFlagKey = `propio_migrated_${user.uid}`;
  if (legacyNickname && !localStorage.getItem(migratedFlagKey)) {
    try {
      const legacyQ = query(
        collection(db, 'dailyLogs'),
        where('nickname', '==', legacyNickname.toLowerCase())
      );
      const legacySnap = await getDocs(legacyQ);
      if (!legacySnap.empty) {
        const importedDaily = {};
        legacySnap.docs.forEach((d) => {
          const item = d.data();
          if (item.date && !statsData?.daily?.[item.date]) {
            const secs = Math.round((item.autoMinutes || 0) * 60);
            importedDaily[item.date] = {
              earnings: Number(item.totalEarnings || 0),
              seconds: secs,
              opiSeconds: secs,
              vriSeconds: 0,
              callsCount: secs > 0 ? 1 : 0,
              updatedAtMs: Date.now(),
            };
          }
        });
        if (Object.keys(importedDaily).length > 0) {
          await setDoc(
            statsRef,
            {
              uid: user.uid,
              displayName,
              photoURL: user.photoURL || '',
              friendCode,
              daily: importedDaily,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          const refreshed = await getDoc(statsRef);
          if (refreshed.exists()) statsData = refreshed.data();
        }
      }
      localStorage.setItem(migratedFlagKey, '1');
    } catch (err) {
      console.warn('Legacy migration skipped:', err);
    }
  } else {
    await setDoc(
      statsRef,
      {
        uid: user.uid,
        displayName,
        photoURL: user.photoURL || '',
        friendCode,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  return {
    ...existing,
    ...profilePayload,
    statsDaily: statsData?.daily || {},
  };
}

/**
 * Syncs a single day's aggregated metrics to userStats/{uid}.
 * Uses merge:true so only that specific date key in `daily` is updated (1 write).
 */
export async function syncDaySummary(user, friendCode, dateISO, dayMetrics) {
  if (!isFirebaseConfigured || !user || !dateISO) return false;
  const statsRef = doc(db, 'userStats', user.uid);
  await setDoc(
    statsRef,
    {
      uid: user.uid,
      displayName: user.displayName || (user.email ? user.email.split('@')[0] : 'Interpreter'),
      photoURL: user.photoURL || '',
      friendCode: friendCode || generateCodeFromUid(user.uid),
      daily: {
        [dateISO]: {
          earnings: Number((dayMetrics.earnings || 0).toFixed(4)),
          seconds: Math.round(dayMetrics.seconds || 0),
          shiftSeconds: Math.round(dayMetrics.shiftSeconds || 0),
          opiSeconds: Math.round(dayMetrics.opiSeconds || 0),
          vriSeconds: Math.round(dayMetrics.vriSeconds || 0),
          callsCount: Number(dayMetrics.callsCount || 0),
          updatedAtMs: Date.now(),
        },
      },
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return true;
}

/**
 * Syncs user preferences & goals to users/{uid}
 */
export async function syncUserPreferences(user, prefs) {
  if (!isFirebaseConfigured || !user) return;
  const userRef = doc(db, 'users', user.uid);
  await setDoc(
    userRef,
    {
      goals: prefs.goals || [],
      settings: prefs.settings || {},
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/**
 * Connects with another interpreter using their Friend Code (e.g. PR-7K4M).
 * Mutual connection stored in `friendships/{sortedPairId}` — zero composite index needed.
 */
export async function addFriendByCode(currentUser, myFriendCode, rawCode) {
  if (!isFirebaseConfigured || !currentUser) {
    return { error: 'Sign in with Google first to add friends.' };
  }

  let normalized = rawCode.trim().toUpperCase();
  if (!normalized) return { error: 'Enter a friend code.' };
  if (!normalized.startsWith('PR-') && normalized.length === 5) {
    normalized = `PR-${normalized}`;
  }

  if (normalized === myFriendCode) {
    return { error: "That's your own friend code!" };
  }

  const codeSnap = await getDoc(doc(db, 'friendCodes', normalized));
  if (!codeSnap.exists()) {
    return { error: `No interpreter found with code "${normalized}".` };
  }

  const target = codeSnap.data();
  const pairId = [currentUser.uid, target.uid].sort().join('_');
  const friendshipRef = doc(db, 'friendships', pairId);

  await setDoc(
    friendshipRef,
    {
      members: [currentUser.uid, target.uid],
      profiles: {
        [currentUser.uid]: {
          uid: currentUser.uid,
          displayName:
            currentUser.displayName ||
            (currentUser.email ? currentUser.email.split('@')[0] : 'Interpreter'),
          photoURL: currentUser.photoURL || '',
          friendCode: myFriendCode,
        },
        [target.uid]: {
          uid: target.uid,
          displayName: target.displayName || 'Interpreter',
          photoURL: target.photoURL || '',
          friendCode: target.friendCode || normalized,
        },
      },
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );

  return { friend: target, pairId, error: null };
}

export async function removeFriendship(pairId) {
  if (!isFirebaseConfigured || !pairId) return;
  await deleteDoc(doc(db, 'friendships', pairId));
}

/**
 * Fetches your stats + all connected friends' stats using direct document reads (1 read per friend).
 * Requires ZERO composite indexes and never leaks strangers' data!
 */
export async function fetchHistoryAndFriendsData(currentUser) {
  if (!isFirebaseConfigured || !currentUser) {
    return { myDaily: {}, friendsList: [], allParticipants: [] };
  }

  // 1. Fetch friendships where currentUser is a member (single-field array-contains, auto-indexed)
  const fQuery = query(
    collection(db, 'friendships'),
    where('members', 'array-contains', currentUser.uid)
  );
  const fSnap = await getDocs(fQuery);

  const friendsMeta = [];
  fSnap.docs.forEach((d) => {
    const data = d.data();
    const otherUid = (data.members || []).find((id) => id !== currentUser.uid);
    if (otherUid) {
      const prof = data.profiles?.[otherUid] || { uid: otherUid, displayName: 'Interpreter' };
      friendsMeta.push({
        pairId: d.id,
        uid: otherUid,
        displayName: prof.displayName || 'Interpreter',
        photoURL: prof.photoURL || '',
        friendCode: prof.friendCode || '',
      });
    }
  });

  // 2. Direct getDoc for self + each friend (fast, parallel, 1 read per user)
  const uidsToRead = [currentUser.uid, ...friendsMeta.map((f) => f.uid)];
  const statSnaps = await Promise.all(
    uidsToRead.map((uid) => getDoc(doc(db, 'userStats', uid)))
  );

  const statsByUid = {};
  statSnaps.forEach((snap, idx) => {
    const uid = uidsToRead[idx];
    statsByUid[uid] = snap.exists() ? snap.data() : { uid, daily: {} };
  });

  const myStatsDoc = statsByUid[currentUser.uid] || { daily: {} };
  const myParticipant = {
    uid: currentUser.uid,
    isMe: true,
    displayName:
      myStatsDoc.displayName ||
      currentUser.displayName ||
      (currentUser.email ? currentUser.email.split('@')[0] : 'You'),
    photoURL: myStatsDoc.photoURL || currentUser.photoURL || '',
    daily: myStatsDoc.daily || {},
  };

  const friendParticipants = friendsMeta.map((f) => {
    const fDoc = statsByUid[f.uid] || { daily: {} };
    return {
      uid: f.uid,
      pairId: f.pairId,
      isMe: false,
      displayName: fDoc.displayName || f.displayName || 'Interpreter',
      photoURL: fDoc.photoURL || f.photoURL || '',
      friendCode: fDoc.friendCode || f.friendCode || '',
      daily: fDoc.daily || {},
    };
  });

  return {
    myDaily: myParticipant.daily,
    friendsList: friendParticipants,
    allParticipants: [myParticipant, ...friendParticipants],
  };
}
