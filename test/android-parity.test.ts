import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const androidRoot = resolve(root, 'android/app/src');

describe('Android native app & Buckwheat-parity structural checks', () => {
  it('contains shared cross-platform specification files', () => {
    expect(existsSync(resolve(root, 'shared/firefleet-spec/math-vectors.json'))).toBe(true);
    expect(existsSync(resolve(root, 'shared/firefleet-spec/design-tokens.json'))).toBe(true);
  });

  it('implements native Android math, offline SQLite, Material You, Glance widget, Quick Tile, and Biometrics', () => {
    const requiredFiles = [
      'main/kotlin/com/nisflow/firefleet/core/math/MoneyCalculator.kt',
      'main/kotlin/com/nisflow/firefleet/core/math/BudgetEngine.kt',
      'main/kotlin/com/nisflow/firefleet/core/data/FireFleetDatabase.kt',
      'main/kotlin/com/nisflow/firefleet/core/data/FireFleetRepository.kt',
      'main/kotlin/com/nisflow/firefleet/ui/theme/Theme.kt',
      'main/kotlin/com/nisflow/firefleet/ui/screens/CalculatorHomeScreen.kt',
      'main/kotlin/com/nisflow/firefleet/ui/screens/HistoryScreen.kt',
      'main/kotlin/com/nisflow/firefleet/ui/screens/AnalyticsScreen.kt',
      'main/kotlin/com/nisflow/firefleet/ui/screens/SettingsScreen.kt',
      'main/kotlin/com/nisflow/firefleet/widget/FireFleetGlanceWidget.kt',
      'main/kotlin/com/nisflow/firefleet/service/QuickLogTileService.kt',
      'main/kotlin/com/nisflow/firefleet/security/BiometricLockHelper.kt',
      'main/res/xml/firefleet_widget_info.xml',
      'main/res/xml/shortcuts.xml',
      'test/kotlin/com/nisflow/firefleet/core/math/MoneyAndBudgetEngineTest.kt',
    ];

    for (const rel of requiredFiles) {
      expect(existsSync(resolve(androidRoot, rel))).toBe(true);
    }

    const manifest = readFileSync(resolve(androidRoot, 'main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toContain('FireFleetGlanceWidgetReceiver');
    expect(manifest).toContain('QuickLogTileService');
    expect(manifest).toContain('android.app.shortcuts');
    expect(manifest).toContain('enableOnBackInvokedCallback="true"');
  });
});
