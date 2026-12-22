import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const webRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../..");

/**
 * `_legacy_web/public/hz-hosting/*` serves copies of the REG.RU hosting files
 * so the server can pull them with curl after a deploy. They must be byte-identical
 * to the canonical files in `deploy/` — this test fails the moment one side drifts.
 */
describe("hz hosting file copies", () => {
  it("public/hz-hosting/proxy.php matches deploy/reg-ru-harmonizer-proxy.php", () => {
    const canonical = readFileSync(
      path.join(webRoot, "../deploy/reg-ru-harmonizer-proxy.php"),
      "utf8",
    );
    const copy = readFileSync(path.join(webRoot, "public/hz-hosting/proxy.php"), "utf8");
    expect(copy).toBe(canonical);
  });

  it("public/hz-hosting/htaccess matches deploy/hz/.htaccess", () => {
    const canonical = readFileSync(path.join(webRoot, "../deploy/hz/.htaccess"), "utf8");
    const copy = readFileSync(path.join(webRoot, "public/hz-hosting/htaccess"), "utf8");
    expect(copy).toBe(canonical);
  });
});

// PHP is available on the hosting server and the local development Mac. The
// existing byte-copy tests still run on CI runners without PHP.
const phpAvailable = spawnSync("php", ["-v"], { encoding: "utf8" }).status === 0;
const phpTest = phpAvailable ? it : it.skip;
describe("PHP widget config cache", () => {
  phpTest("isolates visitors, ignores POSTs, and refuses expired entries", () => {
    const canonical = path.join(webRoot, "../deploy/reg-ru-harmonizer-proxy.php");
    // Load only the proxy's declarations, not the live upstream network call.
    const result = spawnSync("php", ["-r", `
      $src = file_get_contents($argv[1]);
      $end = strpos($src, '$uri = hz_forward_path();');
      eval(substr($src, 5, $end - 5));
      $path = '/api/widget/test-' . bin2hex(random_bytes(6)) . '?lang=ru&tz=Europe%2FMoscow';
      $_SERVER['REQUEST_METHOD'] = 'GET';
      $_SERVER['REMOTE_ADDR'] = '192.0.2.1';
      $a = hz_widget_cache_file($path);
      $same = hz_widget_cache_file($path);
      $_SERVER['REMOTE_ADDR'] = '192.0.2.2';
      $b = hz_widget_cache_file($path);
      $_SERVER['REQUEST_METHOD'] = 'POST';
      $post = hz_widget_cache_file($path);
      $body = '{"id":"test","texts":{},"methods":["ru"]}';
      hz_store_widget_cache($a, 'application/json', $body);
      ob_start();
      $valid = hz_serve_widget_cache($a, 'fresh');
      $read = ob_get_clean();
      $entry = json_decode(file_get_contents($a), true);
      $entry['at'] = time() - WIDGET_CACHE_MAX_STALE - 1;
      file_put_contents($a, json_encode($entry));
      $expired = hz_serve_widget_cache($a, 'stale');
      unlink($a);
      $order = hz_widget_upstream_order(UPSTREAM_IPS[3]);
      echo json_encode([$a === $same, $a !== $b, $post === null, $valid, $read === $body, !$expired,
        $order[0] === UPSTREAM_IPS[3], count(array_unique($order)) === count(UPSTREAM_IPS),
        hz_widget_upstream_order('not-an-allowed-address') === UPSTREAM_IPS]);
    `, canonical], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual([true, true, true, true, true, true, true, true, true]);
  });
});
