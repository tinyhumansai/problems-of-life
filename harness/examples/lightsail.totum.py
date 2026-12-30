"""Question: does the first high-power laser push on a photonic-crystal lightsail reach what its light could give?
Source: Norder, Keskekler and Norte, arXiv:2606.20149 (2026), https://arxiv.org/abs/2606.20149 : a 200 nm thick
silicon nitride sail, pushed by 1070 nm light at 0.3 GW per square metre, moved with about 1400 m s^-2.
Model: the push per area that light gives to a surface that absorbs it, intensity over the speed of light, for
light at normal incidence on a surface at rest. The measured push per area is the sail's mass per area times its
reported average acceleration.
Units: intensity in W m^-2, mass per area in kg m^-2, acceleration in m s^-2, push per area in Pa.
Goal covers: every value in the ranges below. The measured push per area is under the push on an absorber, and
over a quarter of it. It does not cover how much of the sail the beam lit, which the paper does not give, nor the
heating that bends the sail later. A perfect mirror would feel twice the push of an absorber.
"""
from totum import *

electromagnetism = use("electromagnetism")

# Power of the light per area of the beam, in W m^-2.
intensity = unknown("intensity", "W m^-2")
# Mass of the sail per area, in kg m^-2.
areal_density = unknown("areal density", "kg m^-2")
# Average acceleration of the sail in the first 0.05 ms, in m s^-2.
acceleration = unknown("acceleration", "m s^-2")


@theorem(example=[
    intensity == quantity("300000000 W m^-2"),
    areal_density == quantity("0.00034 kg m^-2"),
    acceleration == quantity("1400 m s^-2"),
])
def lightsail_push_against_light_pressure():
    """For every value in the ranges, the sail's mass per area times its acceleration is less than the light pressure
    on an absorbing surface, and four times it is more than that pressure."""
    with given(
        # The source quotes 0.3 GW m^-2; the range for its last digit is the proposal's.
        intensity >= quantity("250000000 W m^-2"),
        intensity <= quantity("350000000 W m^-2"),
        # 54 mg on a 450 mm wafer, from the source, is 3.40e-4 kg m^-2; the range around it is the proposal's.
        areal_density >= quantity("0.00032 kg m^-2"),
        areal_density <= quantity("0.00036 kg m^-2"),
        # The source reports about 1.4e3 m s^-2 from the displacement trace; the range is the proposal's.
        acceleration >= quantity("1350 m s^-2"),
        acceleration <= quantity("1450 m s^-2"),
        example=[
            intensity == quantity("300000000 W m^-2"),
            areal_density == quantity("0.00034 kg m^-2"),
            acceleration == quantity("1400 m s^-2"),
        ],
    ):
        # Push per area of the light on a surface that absorbs all of it, in Pa.
        absorber_pressure = electromagnetism.light_pressure(intensity)
        # Force per area that gives the sail its measured acceleration, in Pa.
        measured_push = areal_density * acceleration
        return show(measured_push < absorber_pressure) and show(4 * measured_push > absorber_pressure)
