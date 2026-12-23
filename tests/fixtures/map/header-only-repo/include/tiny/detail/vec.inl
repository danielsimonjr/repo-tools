#include "tiny/vec.hpp"

namespace tiny {
template <typename T, int N>
T Vec<T, N>::norm() const {
  return std::sqrt(data[0]);
}
}  // namespace tiny
