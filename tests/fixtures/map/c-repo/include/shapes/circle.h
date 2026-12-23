#ifndef SHAPES_CIRCLE_H
#define SHAPES_CIRCLE_H

#include <shapes/point.h>

#ifdef __cplusplus
extern "C" {
#endif

#define CIRCLE_POINTS 32

typedef struct circle {
  point center;
  double radius;
} circle_t;

/** The area of a circle. */
SHAPES_API double circle_area(const circle_t *circle);
double circle_unused(const circle_t *circle);

#ifdef __cplusplus
}
#endif

#endif
