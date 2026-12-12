import Lean

namespace LayoutLaw

-- W and H are whole CSS pixels, Z is an integer percent of the fixture's
-- default root font size. Box edges use hundredths of a CSS pixel.
structure Screen where
  W : Int
  H : Int
  Z : Int

def Allowed (s : Screen) : Prop :=
  320 ≤ s.W ∧ s.W ≤ 3840 ∧ 480 ≤ s.H ∧ s.H ≤ 2160 ∧ 100 ≤ s.Z ∧ s.Z ≤ 200

structure Box where
  left : Int
  top : Int
  right : Int
  bottom : Int

def Disjoint (a b : Box) : Prop :=
  a.right ≤ b.left ∨ b.right ≤ a.left ∨ a.bottom ≤ b.top ∨ b.bottom ≤ a.top

end LayoutLaw
