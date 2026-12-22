#include <assert.h>
#include "shapes/circle.h"

int main(void) {
  circle_t circle = {{0, 0}, 1};
  assert(circle_area(&circle) > 3);
  return 0;
}
