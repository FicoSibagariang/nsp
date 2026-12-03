import { describe, expect, it, spyOn } from 'bun:test';
import db from '../db';
import { _test } from '../index';

describe('Server Lifecycle & Cleanup Intervals (#379)', () => {
  it('catches DB errors in all cleanup tasks without unhandled rejections', async () => {
    const runSpy = spyOn(db, 'run').mockRejectedValue(new Error('DB connection lost'));
    const errorSpy = spyOn(console, 'error').mockImplementation(() => {});

    try {
      await expect(_test.cleanupTokenBlacklist()).resolves.toBeUndefined();
      await expect(_test.cleanupRefreshTokenBlacklist()).resolves.toBeUndefined();
      await expect(_test.cleanupAttempts()).resolves.toBeUndefined();

      expect(errorSpy).toHaveBeenCalledTimes(3);
    } finally {
      runSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it('closes database and exits cleanly on graceful shutdown', async () => {
    const closeSpy = spyOn(db, 'close').mockImplementation(async () => {});
    const logSpy = spyOn(console, 'log').mockImplementation(() => {});
    let exitCode: number | undefined;

    try {
      await _test.shutdown('SIGTERM', (code) => {
        exitCode = code;
      });

      expect(closeSpy).toHaveBeenCalledTimes(1);
      expect(exitCode).toBe(0);
    } finally {
      closeSpy.mockRestore();
      logSpy.mockRestore();
    }
  });

  it('still exits with code 0 if db.close rejects during shutdown', async () => {
    const closeSpy = spyOn(db, 'close').mockImplementation(async () => {
      throw new Error('close failed');
    });
    const logSpy = spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = spyOn(console, 'error').mockImplementation(() => {});
    let exitCode: number | undefined;

    try {
      await _test.shutdown('SIGINT', (code) => {
        exitCode = code;
      });

      expect(closeSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(exitCode).toBe(0);
    } finally {
      closeSpy.mockRestore();
      logSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
