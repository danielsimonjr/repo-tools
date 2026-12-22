#include "shapes/circle.h"
#include "area.h"
#include "version.h"
#include <math.h>

static double square(double value) { return value * value; }

double circle_area(const circle_t *circle) { return area_scale(square(circle->radius)); }

double circle_unused(const circle_t *circle) { return circle->radius; }
