import Checks.Core
import Checks.Certificates
import Checks.Persistence
import Checks.Collections
import Checks.Closure

namespace Checks

def run : Except String Unit := do
  closureChecks
  siblingChecks
  galleryAndFrame
  opaqueChecks
  nativeChecks
  nativeSlices
  admissionChecks
  callbackChecks
  persistence
  certificates
  coreChecks

end Checks
