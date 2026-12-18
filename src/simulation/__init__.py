"""Rules shared by the possession and shot models."""


def clamp(x, a, b):
    return max(a, min(b, x))
